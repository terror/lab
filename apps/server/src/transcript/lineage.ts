import type { ConversationId, EntryId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import {
  type SQL,
  and,
  eq,
  exists,
  isNotNull,
  isNull,
  lte,
  or,
  sql,
} from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';

import { db } from '../core/db';
import { follows } from '../core/records';

const table = schema.conversation;

export type Branch = NonNullable<typeof table.$inferSelect.branch>;

export type Parent = {
  conversationId: ConversationId;
  entryId: EntryId | null;
};

export type Segment = {
  branch: Branch | null;
  cutoff: EntryId | undefined;
  id: ConversationId;
  parent?: Parent;
};

export async function placeOf(
  id: ConversationId
): Promise<{ branch: Branch | null; parent?: Parent }> {
  const [row] = await db
    .select({
      branch: table.branch,
      entryId: table.parentEntryId,
      parentId: table.parentId,
    })
    .from(table)
    .where(eq(table.id, id));

  if (!row || row.parentId === null) {
    return { branch: null };
  }

  return {
    branch: row.branch,
    parent: { conversationId: row.parentId, entryId: row.entryId },
  };
}

export async function lineage(
  id: ConversationId,
  cutoff?: EntryId
): Promise<Segment[]> {
  const { branch, parent } = await placeOf(id);

  const segment = { branch, cutoff, id, parent };

  if (parent === undefined || parent.entryId === null) {
    return [segment];
  }

  return [segment, ...(await lineage(parent.conversationId, parent.entryId))];
}

export function within(
  segments: readonly Segment[],
  {
    conversationId,
    entryId,
  }: { conversationId: AnyPgColumn; entryId: AnyPgColumn }
) {
  return or(
    ...segments.map(({ cutoff, id }) =>
      and(
        eq(conversationId, id),
        cutoff === undefined ? undefined : lte(entryId, cutoff)
      )
    )
  );
}

function ancestorsOf(chats: SQL | undefined) {
  return sql`(
    with recursive ancestor (id, source, cutoff) as (
      select ${table.id}, ${table.parentId}, ${table.parentEntryId}
      from ${table}
      where ${chats}
        and ${isNull(table.deletedAt)}
        and ${isNotNull(table.parentEntryId)}
      union all
      select ancestor.id, ${table.parentId}, ${table.parentEntryId}
      from ancestor
      join ${table} on ${table.id} = ancestor.source
      where ${isNotNull(table.parentEntryId)}
    )
    select
      ancestor.id,
      ancestor.source,
      ancestor.cutoff,
      ${isNotNull(table.deletedAt)} as trashed
    from ancestor
    join ${table} on ${table.id} = ancestor.source
  ) as ancestor`;
}

export function ancestors(ownerId: string) {
  return ancestorsOf(eq(table.ownerId, ownerId));
}

export function openItem(userId: string) {
  const item = schema.libraryItem;

  return or(
    eq(item.ownerId, userId),
    exists(
      db
        .select({ id: table.id })
        .from(table)
        .where(
          and(
            eq(table.id, item.conversationId),
            isNull(table.deletedAt),
            follows(userId)
          )
        )
    ),
    sql`exists (
      select 1
      from ${ancestorsOf(follows(userId))}
      where ancestor.source = ${item.conversationId}
        and ancestor.cutoff >= ${item.entryId}
    )`
  );
}

export function shownIn(
  ownerId: string,
  {
    conversationId,
    entryId,
  }: { conversationId: AnyPgColumn; entryId: AnyPgColumn }
) {
  return sql<ConversationId>`coalesce(
    (
      select max(ancestor.id)
      from ${ancestors(ownerId)}
      where ancestor.trashed
        and ancestor.source = ${conversationId}
        and ancestor.cutoff >= ${entryId}
    ),
    ${conversationId}
  )`;
}
