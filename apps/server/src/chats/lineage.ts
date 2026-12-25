import type { ConversationId, EntryId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { and, eq, isNotNull, isNull, lte, or, sql } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';

import { db } from '../core/db';

const table = schema.conversation;

export type Parent = {
  conversationId: ConversationId;
  entryId: EntryId | null;
};

export type Segment = {
  cutoff: EntryId | undefined;
  id: ConversationId;
  parent?: Parent;
};

export async function parentOf(
  id: ConversationId
): Promise<Parent | undefined> {
  const [row] = await db
    .select({ entryId: table.parentEntryId, parentId: table.parentId })
    .from(table)
    .where(eq(table.id, id));

  if (!row || row.parentId === null) {
    return undefined;
  }

  return { conversationId: row.parentId, entryId: row.entryId };
}

export async function lineage(
  id: ConversationId,
  cutoff?: EntryId
): Promise<Segment[]> {
  const parent = await parentOf(id);

  const segment = { cutoff, id, parent };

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

export function ancestors(ownerId: string) {
  return sql`(
    with recursive ancestor (id, source, cutoff) as (
      select ${table.id}, ${table.parentId}, ${table.parentEntryId}
      from ${table}
      where ${eq(table.ownerId, ownerId)}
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
