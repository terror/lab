import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type {
  AgentChange,
  Conversation,
  ConversationId,
} from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { TitleDoc, titleChat } from '@lab/harness';
import type { ComputerPlace } from '@lab/protocol/details';
import { and, eq } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';

import { db } from '../core/db';
import { harness } from '../core/harness';
import { liveChatsOf } from '../core/records';
import { registry } from '../core/registry';
import { report } from '../core/report';
import { inOrder } from '../core/turns';
import { moveChat } from '../projects/service';
import { type Relation, isBranch } from '../transcript/lineage';
import { submissionOf } from '../transcript/runs';
import { submitMessage } from './messages';
import { addPeople, sharedAgent } from './sharing';

const table = schema.conversation;

export async function markStarted(id: ConversationId, requestId: string) {
  await db.update(table).set({ requestId }).where(eq(table.id, id));
}

export function requestTitle(conversation: Conversation) {
  return titleChat(conversation, registry, BACKGROUND_CONTEXT).catch(report);
}

export function startOnce(
  ownerId: string,
  requestId: string | undefined,
  start: () => Promise<ConversationId>,
  { sends = true }: { sends?: boolean } = {}
) {
  if (requestId === undefined) {
    return start();
  }

  return inOrder(`start ${ownerId} ${requestId}`, async () => {
    const chats = await db
      .select({ id: table.id })
      .from(table)
      .where(and(liveChatsOf(ownerId), eq(table.requestId, requestId)));

    for (const { id } of chats) {
      if (!sends || (await submissionOf(id, requestId))) {
        return id;
      }
    }

    return start();
  });
}

export async function startChat(
  ownerId: string,
  conversation: Conversation,
  {
    agent,
    aside,
    computer,
    openedInId,
    people,
    projectId,
    relation = { kind: 'root' },
    requestId,
    title,
    workspaceId,
  }: {
    agent?: string;
    aside?: boolean;
    computer?: ComputerPlace;
    openedInId?: ConversationId;
    people?: readonly string[];
    projectId?: number;
    relation?: Relation;
    requestId?: string;
    title?: string;
    workspaceId: number;
  },
  start: () => Promise<unknown>
) {
  const now = new Date();

  const { kind: _, ...parent } = relation;

  const branch = isBranch(relation) ? relation.kind : undefined;

  try {
    await db.transaction(async (tx) => {
      await tx.insert(schema.conversation).values({
        agent,
        aside,
        branch,
        computer,
        id: conversation.id,
        openedInId,
        ownerId,
        ...parent,
        requestId,
        sharedAt: people && now,
        title,
        workspaceId,
        ...(branch && { lastMessageAt: now, readAt: now }),
      });

      await addPeople(tx, conversation.id, people ?? []);
    });

    if (
      projectId !== undefined &&
      !(await moveChat(ownerId, conversation.id, projectId))
    ) {
      throw new HTTPException(404, { message: 'Project not found' });
    }

    if (title) {
      await conversation.commit(async (tx) => {
        (await tx.doc(TitleDoc, conversation.id)).title = title;
      }, BACKGROUND_CONTEXT);
    }

    await start();
  } catch (error) {
    await db.transaction(async (tx) => {
      await tx
        .delete(schema.conversation)
        .where(eq(schema.conversation.id, conversation.id));

      await tx
        .insert(schema.conversationDeletion)
        .values({ id: conversation.id, workspaceId })
        .onConflictDoNothing();
    });

    throw error;
  }

  return conversation.id;
}

export async function createChat(
  ownerId: string,
  {
    change,
    computer,
    draft,
    people,
    projectId,
    title,
    workspaceId,
  }: {
    change: AgentChange;
    computer?: ComputerPlace;
    draft: Parameters<typeof submitMessage>[1];
    people?: readonly string[];
    projectId?: number;
    title?: string;
    workspaceId: number;
  }
) {
  const conversation = await harness().createConversation(
    {
      agent: people ? { ...change, ...sharedAgent } : change,
      ownership: { kind: 'ownerless' },
    },
    BACKGROUND_CONTEXT
  );

  const { writer } = draft;

  const id = await startChat(
    ownerId,
    conversation,
    {
      agent: writer.kind === 'agent' ? writer.name : undefined,
      computer,
      people,
      projectId,
      requestId: draft.requestId,
      title,
      workspaceId,
    },
    () => submitMessage(conversation, draft)
  );

  if (draft.content.trim()) {
    await requestTitle(conversation);
  }

  return id;
}
