import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { ConversationId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { TitleDoc } from '@lab/harness';
import type { ChatSummary } from '@lab/protocol/details';
import { and, eq, sql } from 'drizzle-orm';

import { type Transaction, db } from '../core/db';
import { abortChats, harness } from '../core/harness';
import { liveChat, liveChatsOf, withAsides } from '../core/records';
import { report } from '../core/report';
import { flushProjections } from './projections';

const table = schema.conversation;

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

  if (row && pinned) {
    await keepChat(row.id);
  }

  return row && { ...row, pinned };
}

export async function trashChat(
  ownerId: string,
  id: ConversationId,
  { running }: { running?: ConversationId } = {}
): Promise<ChatSummary | undefined> {
  const chat = await chatSummary(ownerId, id);

  if (!chat) {
    return undefined;
  }

  const trashed = await db
    .update(table)
    .set({ deletedAt: new Date() })
    .where(and(withAsides(id), liveChatsOf(ownerId)))
    .returning({ id: table.id });

  await abortChats(
    trashed.map((row) => row.id),
    { except: running }
  ).catch(report);

  return trashed.length > 0 ? chat : undefined;
}

export async function keepChat(
  id: ConversationId,
  tx: Pick<Transaction, 'update'> = db
) {
  await tx.update(table).set({ aside: false }).where(eq(table.id, id));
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

const justBefore = sql`${table.lastMessageAt} - interval '1 microsecond'`;

export async function setUnread(userId: string, id: ConversationId) {
  await flushProjections();

  const member = schema.conversationMember;

  await db
    .update(table)
    .set({ readAt: justBefore })
    .where(liveChat(userId, id));

  await db
    .update(member)
    .set({
      readAt: sql`(select ${justBefore} from ${table} where ${table.id} = ${id})`,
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
