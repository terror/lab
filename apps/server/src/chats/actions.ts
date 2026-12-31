import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type {
  AgentChange,
  Conversation,
  ConversationId,
} from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { TitleDoc, titleChat } from '@lab/harness';
import type { ChatSummary, ComputerPlace } from '@lab/protocol/details';
import { type SQL, and, eq, sql } from 'drizzle-orm';
import { defineMiddleware } from 'hono/handler';
import { HTTPException } from 'hono/http-exception';

import type { User } from '../account/auth';
import { db } from '../core/db';
import { harness } from '../core/harness';
import { toConversationId } from '../core/ids';
import {
  liveChat,
  liveChatsOf,
  openApp,
  openChat,
  ownedApp,
} from '../core/records';
import { registry } from '../core/registry';
import { report } from '../core/report';
import { inOrder } from '../core/turns';
import { moveChat } from '../projects/service';
import { type Relation, isBranch } from '../transcript/lineage';
import { submitMessage } from './messages';
import { flushProjections } from './projections';
import { addPeople, sharedAgent } from './sharing';

const table = schema.conversation;

function chatGate(
  reach: (
    userId: string,
    id: ConversationId,
    artifactId?: string
  ) => SQL | undefined
) {
  return defineMiddleware<{
    Variables: {
      computer: ComputerPlace | null;
      conversation: Conversation;
      ownerId: string;
      pinned: boolean;
      projectId: number | null;
      shared: boolean;
      user: User;
    };
  }>(async (c, next) => {
    const [record] = await db
      .select({
        computer: table.computer,
        id: table.id,
        ownerId: table.ownerId,
        pinnedAt: table.pinnedAt,
        projectId: table.projectId,
        sharedAt: table.sharedAt,
      })
      .from(table)
      .where(
        reach(
          c.get('user').id,
          toConversationId(Number(c.req.param('id'))),
          c.req.param('artifactId')
        )
      );

    const conversation =
      record && (await harness().conversation(record.id, BACKGROUND_CONTEXT));

    if (!conversation) {
      throw new HTTPException(404, { message: 'Conversation not found' });
    }

    c.set('computer', record.computer);
    c.set('conversation', conversation);
    c.set('ownerId', record.ownerId);
    c.set('pinned', record.pinnedAt !== null);
    c.set('projectId', record.projectId);
    c.set('shared', record.sharedAt !== null);

    await next();
  });
}

export const ownedChat = chatGate(liveChat);

export const readableChat = chatGate(openChat);

export const changeableApp = chatGate(ownedApp);

export const readableApp = chatGate(openApp);

export async function chatSummary(
  ownerId: string,
  id: ConversationId
): Promise<ChatSummary | undefined> {
  const [row] = await db
    .select({ id: table.id, pinnedAt: table.pinnedAt, title: table.title })
    .from(table)
    .where(liveChat(ownerId, id));

  return row && { id: row.id, pinned: row.pinnedAt !== null, title: row.title };
}

export async function renameChat(
  ownerId: string,
  id: ConversationId,
  title: string
): Promise<ChatSummary | undefined> {
  const chat = await chatSummary(ownerId, id);

  const conversation =
    chat && (await harness().conversation(id, BACKGROUND_CONTEXT));

  if (!chat || !conversation) {
    return undefined;
  }

  await conversation.commit(async (tx) => {
    const doc = await tx.doc(TitleDoc, conversation.id);

    doc.title = title;
    delete doc.after;
  }, BACKGROUND_CONTEXT);

  return { ...chat, title };
}

export async function pinChat(
  ownerId: string,
  id: ConversationId,
  pinned: boolean
): Promise<ChatSummary | undefined> {
  const [row] = await db
    .update(table)
    .set({ pinnedAt: pinned ? new Date() : null })
    .where(liveChat(ownerId, id))
    .returning({ id: table.id, title: table.title });

  return row && { ...row, pinned };
}

export async function keepChat(id: ConversationId) {
  await db.update(table).set({ aside: false }).where(eq(table.id, id));
}

export async function readChat(userId: string, id: ConversationId) {
  await flushProjections();

  const member = schema.conversationMember;

  await db
    .update(table)
    .set({ readAt: sql`${table.lastMessageAt}` })
    .where(liveChat(userId, id));

  await db
    .update(member)
    .set({
      readAt: sql`(select ${table.lastMessageAt} from ${table} where ${table.id} = ${id})`,
    })
    .where(and(eq(member.conversationId, id), eq(member.userId, userId)));
}

export async function markUnread(userId: string, id: ConversationId) {
  const member = schema.conversationMember;

  await db.update(table).set({ readAt: null }).where(liveChat(userId, id));

  await db
    .update(member)
    .set({ readAt: null })
    .where(and(eq(member.conversationId, id), eq(member.userId, userId)));
}

export function requestTitle(conversation: Conversation) {
  return titleChat(conversation, registry, BACKGROUND_CONTEXT).catch(report);
}

export function startOnce(
  ownerId: string,
  requestId: string | undefined,
  start: () => Promise<ConversationId>
) {
  if (requestId === undefined) {
    return start();
  }

  return inOrder(`start ${ownerId} ${requestId}`, async () => {
    const [started] = await db
      .select({ id: table.id })
      .from(table)
      .where(and(liveChatsOf(ownerId), eq(table.requestId, requestId)));

    if (started) {
      return started.id;
    }

    const id = await start();

    await db.update(table).set({ requestId }).where(eq(table.id, id));

    return id;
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
