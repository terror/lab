import type { ConversationId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { sortSchema } from '@lab/protocol/schemas';
import {
  and,
  asc,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  or,
  sql,
} from 'drizzle-orm';
import { z } from 'zod';

import type { User } from '../account/auth';
import { db } from '../core/db';
import { ownsOrFollows } from '../core/records';
import { askedBy } from '../transcript/payer';
import { running, waiting } from './activity';
import { after, encode, sorts } from './cursor';
import { flushProjections } from './projections';
import { membership, unreadBy, unreadColumn } from './unread';

export const listSchema = z.object({
  cursor: z.string().min(1).max(2_000).optional(),
  filter: z.enum(['all', 'pinned', 'recent']).default('all'),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  project: z.coerce.number().int().positive().optional(),
  sort: sortSchema.default('activity'),
});

const filters = {
  all: () =>
    and(
      or(
        isNull(schema.conversation.agent),
        isNotNull(schema.conversation.pinnedAt),
        isNotNull(schema.conversation.projectId)
      ),
      eq(schema.conversation.aside, false),
      isNull(schema.conversation.deletedAt)
    ),
  pinned: () =>
    and(
      isNotNull(schema.conversation.pinnedAt),
      isNull(schema.conversation.deletedAt)
    ),
  recent: () =>
    and(
      isNull(schema.conversation.agent),
      isNull(schema.conversation.pinnedAt),
      isNull(schema.conversation.projectId),
      isNull(schema.conversation.sharedAt),
      eq(schema.conversation.aside, false),
      isNull(schema.conversation.deletedAt)
    ),
};

async function waitingFor(
  userId: string,
  chats: readonly { id: ConversationId; ownerId: string }[]
) {
  const asking = await waiting(chats.map(({ id }) => id));

  return askedBy(
    userId,
    chats.filter(({ id }) => asking.has(id))
  );
}

export async function listConversations(
  user: User,
  { cursor, filter, limit, project, sort }: z.infer<typeof listSchema>
) {
  await flushProjections();

  const { ascending, keys } = sorts[sort];

  const order = ascending ? asc : desc;

  const position = sql<string[]>`array[${sql.join(
    keys(schema.conversation).map((key) => sql`(${key})::text`),
    sql`, `
  )}]`;

  const rows = await db
    .select({
      id: schema.conversation.id,
      ownerId: schema.conversation.ownerId,
      pinnedAt: schema.conversation.pinnedAt,
      position,
      projectId: schema.conversation.projectId,
      sharedAt: schema.conversation.sharedAt,
      title: schema.conversation.title,
      unread: unreadColumn,
    })
    .from(schema.conversation)
    .where(
      and(
        eq(schema.conversation.ownerId, user.id),
        filters[filter](),
        project === undefined
          ? undefined
          : eq(schema.conversation.projectId, project),
        cursor === undefined ? undefined : after(cursor, sort)
      )
    )
    .orderBy(
      ...keys(schema.conversation).map((key) => order(key)),
      order(schema.conversation.id)
    )
    .limit(limit + 1);

  const page = rows.slice(0, limit);

  const last = page.at(-1);

  const next =
    last && rows.length > limit ? encode(last.position, last.id) : undefined;

  const busy = await running();

  const asking = await waitingFor(
    user.id,
    page.filter(({ id }) => busy.has(id))
  );

  return {
    conversations: page.map((row) => ({
      id: row.id,
      owned: true,
      pinned: row.pinnedAt !== null,
      projectId: row.projectId,
      running: busy.has(row.id),
      shared: row.sharedAt !== null,
      title: row.title,
      unread: row.unread && !busy.has(row.id),
      waiting: asking.has(row.id),
    })),
    next: next ?? null,
  };
}

export async function listActive(userId: string) {
  const ids = [...(await running())];

  if (ids.length === 0) {
    return [];
  }

  await flushProjections();

  const table = schema.conversation;

  const rows = await db
    .select({ id: table.id, ownerId: table.ownerId, title: table.title })
    .from(table)
    .where(
      and(
        inArray(table.id, ids),
        isNull(table.deletedAt),
        ownsOrFollows(userId)
      )
    )
    .orderBy(table.id);

  const asking = await waitingFor(userId, rows);

  return rows.map(({ id, title }) => ({ id, title, waiting: asking.has(id) }));
}

const SHARED_LIMIT = 100;

export async function listShared(userId: string) {
  await flushProjections();

  const table = schema.conversation;

  const member = schema.conversationMember;

  const rows = await db
    .select({
      id: table.id,
      ownerId: table.ownerId,
      title: table.title,
      unread: unreadBy(userId),
    })
    .from(table)
    .leftJoin(member, membership(userId))
    .where(
      and(
        isNotNull(table.sharedAt),
        isNull(table.deletedAt),
        or(
          isNotNull(member.userId),
          and(
            eq(table.ownerId, userId),
            isNull(table.pinnedAt),
            isNull(table.projectId)
          )
        )
      )
    )
    .orderBy(desc(table.lastMessageAt), desc(table.id))
    .limit(SHARED_LIMIT);

  const busy = await running();

  const asking = await waitingFor(
    userId,
    rows.filter(({ id }) => busy.has(id))
  );

  return rows.map(({ id, ownerId, title, unread }) => ({
    id,
    owned: ownerId === userId,
    running: busy.has(id),
    shared: true,
    title,
    unread: unread && !busy.has(id),
    waiting: asking.has(id),
  }));
}
