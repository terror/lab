import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type {
  AgentChange,
  Conversation,
  ConversationId,
} from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { TitleDoc, titleChat } from '@lab/harness';
import { assertNever } from '@lab/protocol/assert';
import { type ComputerPlace, isToolName } from '@lab/protocol/details';
import { agentOf } from '@lab/protocol/messages';
import { toolPolicy } from '@lab/protocol/tools';
import { and, eq } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';

import { type Transaction, db, lockOwner } from '../core/db';
import { harness } from '../core/harness';
import { isTemporary, ownChats } from '../core/records';
import { registry } from '../core/registry';
import { report } from '../core/report';
import { inOrder } from '../core/turns';
import { pruneUploads } from '../files/storage';
import { moveChat } from '../projects/service';
import {
  type Descendant,
  type Relation,
  isBranch,
  lineage,
  unshown,
} from '../transcript/lineage';
import { submissionOf } from '../transcript/runs';
import { submitMessage } from './messages';
import { lockChats, removeChat } from './removal';
import { addPeople, sharedAgent } from './sharing';
import { temporaryAgent } from './temporary';

const table = schema.conversation;

export type Place =
  | { kind: 'app-home' }
  | { kind: 'listed' }
  | { kind: 'side'; of: ConversationId };

function placed(place: Place) {
  switch (place.kind) {
    case 'app-home':
      return { aside: true };
    case 'listed':
      return { aside: false };
    case 'side':
      return { aside: true, openedInId: place.of };
    default:
      return assertNever(place);
  }
}

export async function markStarted(id: ConversationId, requestId: string) {
  await db.update(table).set({ requestId }).where(eq(table.id, id));
}

export async function requestTitle(conversation: Conversation) {
  if (await isTemporary(conversation.id)) {
    return;
  }

  await titleChat(conversation, registry, BACKGROUND_CONTEXT).catch(report);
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
      .where(and(ownChats(ownerId), eq(table.requestId, requestId)));

    for (const { id } of chats) {
      if (!sends || (await submissionOf(id, requestId))) {
        return id;
      }
    }

    return start();
  });
}

async function checkShown(
  tx: Transaction,
  { parentEntryId, parentId }: Exclude<Descendant, { kind: 'restart' }>
) {
  const deletion = schema.conversationDeletion;

  const lost = await tx.$count(
    deletion,
    and(
      eq(deletion.id, parentId),
      unshown({ conversationId: deletion.id, entryId: parentEntryId })
    )
  );

  if (lost > 0) {
    throw new HTTPException(404, { message: 'Conversation not found' });
  }
}

export async function startChat(
  ownerId: string,
  conversation: Conversation,
  {
    agent,
    computer,
    people,
    place = { kind: 'listed' },
    projectId,
    relation = { kind: 'root' },
    requestId,
    temporary,
    title,
  }: {
    agent?: string;
    computer?: ComputerPlace;
    people?: readonly string[];
    place?: Place;
    projectId?: number;
    relation?: Relation;
    requestId?: string;
    temporary?: boolean;
    title?: string;
  },
  start: () => Promise<unknown>
) {
  const now = new Date();

  const { kind: _, ...parent } = relation;

  const branch = isBranch(relation) ? relation.kind : undefined;

  try {
    await db.transaction(async (tx) => {
      if (relation.kind !== 'root' && relation.kind !== 'restart') {
        await lockOwner(tx, ownerId);
        await checkShown(tx, relation);
      }

      await tx.insert(schema.conversation).values({
        agent,
        branch,
        computer,
        id: conversation.id,
        ownerId,
        ...parent,
        ...placed(place),
        requestId,
        sharedAt: people && now,
        temporary,
        title,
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
    const segments = await lineage(conversation.id);

    const released = await db.transaction(async (tx) => {
      await lockOwner(tx, ownerId);
      await lockChats(tx, segments);

      await tx
        .insert(schema.conversationDeletion)
        .values({ id: conversation.id })
        .onConflictDoNothing();

      return removeChat(tx, conversation.id);
    });

    if (released.length > 0) {
      await pruneUploads(ownerId, released).catch(report);
    }

    throw error;
  }

  return conversation.id;
}

export function limitsOf(agent: string | undefined): AgentChange {
  if (agent === undefined) {
    return {};
  }

  const withheld = registry
    .snapshot()
    .tools()
    .flatMap(({ tool }) =>
      isToolName(tool.name) && toolPolicy[tool.name].withheld ? [tool] : []
    );

  return { tools: { remove: withheld } };
}

export async function createChat(
  ownerId: string,
  {
    change,
    computer,
    draft,
    people,
    projectId,
    temporary,
    title,
  }: {
    change: AgentChange;
    computer?: ComputerPlace;
    draft: Parameters<typeof submitMessage>[1];
    people?: readonly string[];
    projectId?: number;
    temporary?: boolean;
    title?: string;
  }
) {
  const { writer } = draft;

  const agent = agentOf(writer);

  const conversation = await harness().createConversation(
    {
      agent: {
        ...change,
        ...(people && sharedAgent),
        ...(temporary && temporaryAgent),
        ...limitsOf(agent),
      },
      ownership: { kind: 'ownerless' },
    },
    BACKGROUND_CONTEXT
  );

  const id = await startChat(
    ownerId,
    conversation,
    {
      agent,
      computer,
      people,
      projectId,
      requestId: draft.requestId,
      temporary,
      title,
    },
    () => submitMessage(conversation, draft)
  );

  if (draft.content.trim()) {
    await requestTitle(conversation);
  }

  return id;
}
