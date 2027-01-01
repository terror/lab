import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { ConversationId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import {
  and,
  eq,
  exists,
  ilike,
  inArray,
  isNotNull,
  isNull,
  not,
  notExists,
  or,
  sql,
} from 'drizzle-orm';
import { type AnyPgColumn, alias } from 'drizzle-orm/pg-core';

import { db } from './db';
import { harness } from './harness';
import { storable } from './text';

export async function owners(ids: readonly ConversationId[]) {
  if (ids.length === 0) {
    return new Map<ConversationId, string>();
  }

  const unique = [...new Set(ids)];

  const [live, deleted] = await Promise.all([
    db
      .select({
        id: schema.conversation.id,
        ownerId: schema.conversation.ownerId,
      })
      .from(schema.conversation)
      .where(inArray(schema.conversation.id, unique)),
    db
      .select({
        id: schema.conversationDeletion.id,
        ownerId: schema.conversationDeletion.ownerId,
      })
      .from(schema.conversationDeletion)
      .where(
        and(
          inArray(schema.conversationDeletion.id, unique),
          isNotNull(schema.conversationDeletion.ownerId)
        )
      ),
  ]);

  return new Map(
    [...deleted, ...live].flatMap(({ id, ownerId }) =>
      ownerId === null ? [] : [[id, ownerId] as const]
    )
  );
}

export const notTrashed = isNull(schema.conversation.deletedAt);

export function purged(id: AnyPgColumn) {
  const deletion = schema.conversationDeletion;

  return sql`exists (select 1 from ${deletion} where ${deletion.id} = ${id})`;
}

export const keepsApps = not(purged(schema.conversation.id));

export const lasting = eq(schema.conversation.temporary, false);

export const listed = and(
  eq(schema.conversation.aside, false),
  lasting,
  notTrashed
);

export function ownChats(ownerId: string) {
  return and(eq(schema.conversation.ownerId, ownerId), notTrashed);
}

export function ownChat(ownerId: string, id: ConversationId) {
  return and(eq(schema.conversation.id, id), ownChats(ownerId));
}

export function liveChatsOf(ownerId: string) {
  return and(ownChats(ownerId), lasting);
}

export function liveChat(ownerId: string, id: ConversationId) {
  return and(eq(schema.conversation.id, id), liveChatsOf(ownerId));
}

export function privateChat(ownerId: string, id: ConversationId) {
  return and(liveChat(ownerId, id), isNull(schema.conversation.sharedAt));
}

export function readableChats(ownerId: string) {
  return and(
    liveChatsOf(ownerId),
    isNull(schema.conversation.agent),
    isNull(schema.conversation.sharedAt)
  );
}

export function withAsides(id: ConversationId) {
  return or(
    eq(schema.conversation.id, id),
    and(
      eq(schema.conversation.openedInId, id),
      eq(schema.conversation.aside, true)
    )
  );
}

export function follows(userId: string) {
  const member = schema.conversationMember;

  return and(
    isNotNull(schema.conversation.sharedAt),
    exists(
      db
        .select({ id: member.userId })
        .from(member)
        .where(
          and(
            eq(member.conversationId, schema.conversation.id),
            eq(member.userId, userId)
          )
        )
    )
  );
}

export function ownsOrFollows(userId: string) {
  return or(eq(schema.conversation.ownerId, userId), follows(userId));
}

export function openChats(userId: string) {
  return and(notTrashed, ownsOrFollows(userId));
}

export function openChat(userId: string, id: ConversationId) {
  return and(eq(schema.conversation.id, id), openChats(userId));
}

export async function canOpen(userId: string, id: ConversationId) {
  return (await db.$count(schema.conversation, openChat(userId, id))) > 0;
}

export type AppPlace = { artifactId: string; conversationId: ConversationId };

export function appKey({ artifactId, conversationId }: AppPlace) {
  return `${conversationId}/${artifactId}`;
}

export function ofApp(
  table: { artifactId: AnyPgColumn; conversationId: AnyPgColumn },
  { artifactId, conversationId }: AppPlace
) {
  return and(
    eq(table.conversationId, conversationId),
    eq(table.artifactId, artifactId)
  );
}

function sharesApp(userId: string, artifactId: string | undefined) {
  const member = schema.appMember;

  return exists(
    db
      .select({ id: member.userId })
      .from(member)
      .where(
        and(
          eq(member.conversationId, schema.conversation.id),
          eq(member.userId, userId),
          artifactId === undefined
            ? undefined
            : eq(member.artifactId, artifactId)
        )
      )
  );
}

export function ownedApp(ownerId: string, id: ConversationId) {
  return and(
    eq(schema.conversation.id, id),
    eq(schema.conversation.ownerId, ownerId),
    keepsApps
  );
}

export function openApp(
  userId: string,
  id: ConversationId,
  artifactId?: string
) {
  return and(
    eq(schema.conversation.id, id),
    keepsApps,
    or(ownsOrFollows(userId), sharesApp(userId, artifactId))
  );
}

export async function canOpenApp(
  userId: string,
  id: ConversationId,
  artifactId?: string
) {
  return (
    (await db.$count(schema.conversation, openApp(userId, id, artifactId))) > 0
  );
}

export async function sharedSince(id: ConversationId) {
  const [row] = await db
    .select({ sharedAt: schema.conversation.sharedAt })
    .from(schema.conversation)
    .where(eq(schema.conversation.id, id));

  return row?.sharedAt ?? undefined;
}

export async function requireConversation(id: ConversationId) {
  const conversation = await harness().conversation(id, BACKGROUND_CONTEXT);

  if (!conversation) {
    throw new Error('This chat is gone.');
  }

  return conversation;
}

export function inLastingChat(id: AnyPgColumn) {
  const chat = alias(schema.conversation, 'chat');

  return notExists(
    db
      .select({ id: chat.id })
      .from(chat)
      .where(and(eq(chat.id, id), eq(chat.temporary, true)))
  );
}

export async function isTemporary(id: ConversationId) {
  return (
    (await db.$count(
      schema.conversation,
      and(
        eq(schema.conversation.id, id),
        eq(schema.conversation.temporary, true)
      )
    )) > 0
  );
}

export const confined = or(
  isNotNull(schema.conversation.sharedAt),
  eq(schema.conversation.temporary, true)
);

export async function isConfined(id: ConversationId) {
  return (
    (await db.$count(
      schema.conversation,
      and(eq(schema.conversation.id, id), confined)
    )) > 0
  );
}

export async function isShared(id: ConversationId) {
  return (await sharedSince(id)) !== undefined;
}

export function contains(column: AnyPgColumn, search: string) {
  const pattern = storable(search).replace(
    /[\\%_]/g,
    (character) => `\\${character}`
  );

  return ilike(column, `%${pattern}%`);
}

type Chat = { id: ConversationId; ownerId: string };

async function delegator(conversationId: ConversationId) {
  const record = await harness().commit(
    (tx) => tx.conversation(conversationId),
    BACKGROUND_CONTEXT
  );

  return record?.owner?.conversationId;
}

export async function chatOf(
  conversationId: ConversationId
): Promise<Chat | undefined> {
  const ownerId = (await owners([conversationId])).get(conversationId);

  if (ownerId) {
    return { id: conversationId, ownerId };
  }

  const parent = await delegator(conversationId);

  return parent === undefined ? undefined : chatOf(parent);
}

export async function conversationOwner(conversationId: ConversationId) {
  return (await chatOf(conversationId))?.ownerId;
}

async function lookupChat(conversationId: ConversationId) {
  const chat = await chatOf(conversationId);

  if (!chat) {
    throw new Error('This chat has no owner.');
  }

  return chat;
}

const knownChats = new Map<ConversationId, Promise<Chat>>();

export function requireChat(conversationId: ConversationId) {
  const known = knownChats.get(conversationId) ?? lookupChat(conversationId);

  knownChats.set(conversationId, known);

  known.catch(() => knownChats.delete(conversationId));

  return known;
}

export async function requireOwner(conversationId: ConversationId) {
  return (await requireChat(conversationId)).ownerId;
}
