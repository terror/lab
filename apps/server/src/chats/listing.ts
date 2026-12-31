import type { ConversationId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { listedActivity } from '@lab/protocol/activity';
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
import { listed, notTrashed, openChats } from '../core/records';
import { askedBy } from '../transcript/payer';
import { running, waiting } from './activity';
import { after, encode, sorts } from './cursor';
import { flushProjections } from './projections';
import { membership, unreadBy, unreadColumn } from './unread';

export const sharedSchema = z.object({
  cursor: z.string().min(1).max(2_000).optional(),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(100)
    .default(50)
    .describe('Show <COUNT> chats'),
});

export const listSchema = z.object({
  cursor: sharedSchema.shape.cursor,
  filter: z.enum(['all', 'pinned', 'recent']).default('all'),
  limit: sharedSchema.shape.limit,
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
      listed
    ),
  pinned: () => and(isNotNull(schema.conversation.pinnedAt), notTrashed),
  recent: () =>
    and(
      isNull(schema.conversation.agent),
      isNull(schema.conversation.pinnedAt),
      isNull(schema.conversation.projectId),
      isNull(schema.conversation.sharedAt),
      listed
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

function marksOf(
  id: ConversationId,
  unseen: boolean,
  {
    asking,
    busy,
  }: { asking: ReadonlySet<number>; busy: ReadonlySet<ConversationId> }
) {
  const marks = {
    running: busy.has(id),
    unread: unseen && !busy.has(id),
    waiting: asking.has(id),
  };

  return { ...marks, activity: listedActivity(marks) };
}

function placed(sort: z.infer<typeof sortSchema>) {
  const { ascending, keys } = sorts[sort];

  const order = ascending ? asc : desc;

  const columns = keys(schema.conversation);

  return {
    order: [...columns.map((key) => order(key)), order(schema.conversation.id)],
    position: sql<string[]>`array[${sql.join(
      columns.map((key) => sql`(${key})::text`),
      sql`, `
    )}]`,
  };
}

function paged<T extends { id: ConversationId; position: string[] }>(
  rows: T[],
  limit: number
) {
  const page = rows.slice(0, limit);

  const last = page.at(-1);

  return {
    next: last && rows.length > limit ? encode(last.position, last.id) : null,
    page,
  };
}

export async function listConversations(
  user: User,
  { cursor, filter, limit, project, sort }: z.infer<typeof listSchema>
) {
  await flushProjections();

  const { order, position } = placed(sort);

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
    .orderBy(...order)
    .limit(limit + 1);

  const { next, page } = paged(rows, limit);

  const busy = await running();

  const asking = await waitingFor(
    user.id,
    page.filter(({ id }) => busy.has(id))
  );

  return {
    conversations: page.map((row) => ({
      ...marksOf(row.id, row.unread, { asking, busy }),
      id: row.id,
      owned: true,
      pinned: row.pinnedAt !== null,
      projectId: row.projectId,
      shared: row.sharedAt !== null,
      title: row.title,
    })),
    next,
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
    .where(and(inArray(table.id, ids), openChats(userId)))
    .orderBy(table.id);

  const asking = await waitingFor(userId, rows);

  return rows.map(({ id, title }) => ({ id, title, waiting: asking.has(id) }));
}

export async function listShared(
  userId: string,
  { cursor, limit }: z.infer<typeof sharedSchema>
) {
  await flushProjections();

  const { order, position } = placed('activity');

  const table = schema.conversation;

  const member = schema.conversationMember;

  const rows = await db
    .select({
      id: table.id,
      ownerId: table.ownerId,
      position,
      title: table.title,
      unread: unreadBy(userId),
    })
    .from(table)
    .leftJoin(member, membership(userId))
    .where(
      and(
        isNotNull(table.sharedAt),
        notTrashed,
        or(
          isNotNull(member.userId),
          and(
            eq(table.ownerId, userId),
            isNull(table.pinnedAt),
            isNull(table.projectId)
          )
        ),
        cursor === undefined ? undefined : after(cursor, 'activity')
      )
    )
    .orderBy(...order)
    .limit(limit + 1);

  const { next, page } = paged(rows, limit);

  const busy = await running();

  const asking = await waitingFor(
    userId,
    page.filter(({ id }) => busy.has(id))
  );

  return {
    chats: page.map(({ id, ownerId, title, unread }) => ({
      ...marksOf(id, unread, { asking, busy }),
      id,
      owned: ownerId === userId,
      shared: true,
      title,
    })),
    next,
  };
}
