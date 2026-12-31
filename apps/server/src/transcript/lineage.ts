import type { ConversationId, EntryId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import {
  type SQL,
  and,
  eq,
  exists,
  gte,
  inArray,
  isNotNull,
  lte,
  notExists,
  or,
  sql,
} from 'drizzle-orm';
import { type AnyPgColumn, alias } from 'drizzle-orm/pg-core';

import { type Transaction, db } from '../core/db';
import { follows, notTrashed, openChats, purged } from '../core/records';

const table = schema.conversation;

type From<Kind> = {
  kind: Kind;
  parentEntryId: EntryId;
  parentId: ConversationId;
};

type Branch = From<'fork'> | From<'side'>;

export type Descendant =
  | Branch
  | From<'version'>
  | { kind: 'restart'; parentId: ConversationId };

export type Relation = Descendant | { kind: 'root' };

export type Segment = {
  cutoff: EntryId | undefined;
  id: ConversationId;
  relation: Relation;
};

export function isBranch(relation: Relation): relation is Branch {
  return relation.kind === 'fork' || relation.kind === 'side';
}

export function startOf({ id, relation }: Pick<Segment, 'id' | 'relation'>) {
  return relation.kind === 'restart' ? relation.parentId : id;
}

export async function relationOf(id: ConversationId): Promise<Relation> {
  const [row] = await db
    .select({
      branch: table.branch,
      parentEntryId: table.parentEntryId,
      parentId: table.parentId,
    })
    .from(table)
    .where(eq(table.id, id));

  if (!row || row.parentId === null) {
    return { kind: 'root' };
  }

  const { branch, parentEntryId, parentId } = row;

  if (parentEntryId === null) {
    return { kind: 'restart', parentId };
  }

  return { kind: branch ?? 'version', parentEntryId, parentId };
}

export async function lineage(
  id: ConversationId,
  cutoff?: EntryId
): Promise<Segment[]> {
  const relation = await relationOf(id);

  const segment = { cutoff, id, relation };

  if (relation.kind === 'root' || relation.kind === 'restart') {
    return [segment];
  }

  return [
    segment,
    ...(await lineage(relation.parentId, relation.parentEntryId)),
  ];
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

const branch = alias(table, 'branch');

export function unshown({
  conversationId,
  entryId,
}: {
  conversationId: AnyPgColumn;
  entryId: AnyPgColumn | EntryId;
}) {
  return and(
    purged(conversationId),
    notExists(
      db
        .select({ id: branch.id })
        .from(branch)
        .where(
          and(
            eq(branch.parentId, conversationId),
            gte(branch.parentEntryId, entryId)
          )
        )
    )
  );
}

export async function dropUnshown(
  tx: Transaction,
  saved: typeof schema.libraryItem | typeof schema.messageText,
  rows: readonly { entryId: EntryId }[]
) {
  if (rows.length === 0) {
    return;
  }

  await tx.delete(saved).where(
    and(
      inArray(
        saved.entryId,
        rows.map(({ entryId }) => entryId)
      ),
      unshown(saved)
    )
  );
}

export async function clearNames(tx: Transaction, where: SQL) {
  await tx
    .update(schema.app)
    .set({ title: '' })
    .where(and(where, unshown(schema.app)));
}

export function ancestors(
  userId: string,
  chats: SQL | undefined = eq(table.ownerId, userId)
) {
  return sql`(
    with recursive ancestor (id, source, cutoff) as (
      select ${table.id}, ${table.parentId}, ${table.parentEntryId}
      from ${table}
      where ${chats}
        and ${notTrashed}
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
      not (${openChats(userId)}) as hidden
    from ancestor
    join ${table} on ${table.id} = ancestor.source
  ) as ancestor`;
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
          and(eq(table.id, item.conversationId), notTrashed, follows(userId))
        )
    ),
    sql`exists (
      select 1
      from ${ancestors(userId, follows(userId))}
      where ancestor.source = ${item.conversationId}
        and ancestor.cutoff >= ${item.entryId}
    )`
  );
}

export const documentItem = and(
  eq(schema.libraryItem.entryId, schema.document.entryId),
  eq(schema.libraryItem.position, schema.document.position)
);

export function openDocument(userId: string) {
  return or(
    eq(schema.document.ownerId, userId),
    exists(
      db
        .select({ id: schema.libraryItem.id })
        .from(schema.libraryItem)
        .where(and(documentItem, openItem(userId)))
    )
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
      where ancestor.hidden
        and ancestor.source = ${conversationId}
        and ancestor.cutoff >= ${entryId}
    ),
    ${conversationId}
  )`;
}
