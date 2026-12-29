import type { ConversationId, EntryId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { and, eq, inArray, isNotNull, isNull, lt, lte, or } from 'drizzle-orm';

import { db } from '../core/db';
import { type Segment, lineage } from '../transcript/lineage';

const table = schema.conversation;

type Fork = { after: number | null; chats: number[] };

type Group = {
  after: EntryId | null;
  branches: ConversationId[];
  original: ConversationId;
};

function current(group: Group, segments: readonly Segment[]) {
  if (group.after === null) {
    return segments.at(-1)?.id;
  }

  const index = segments.findIndex(({ id }) => id === group.original);

  return segments[index]?.cutoff === group.after
    ? segments[index - 1]?.id
    : group.original;
}

function before(segment: Segment, below: Segment | undefined) {
  if (segment.cutoff === undefined) {
    return isNotNull(table.parentEntryId);
  }

  return below?.branch
    ? lt(table.parentEntryId, segment.cutoff)
    : lte(table.parentEntryId, segment.cutoff);
}

async function liveChats(ownerId: string, ids: readonly ConversationId[]) {
  if (ids.length === 0) {
    return new Set<ConversationId>();
  }

  const rows = await db
    .select({ id: table.id })
    .from(table)
    .where(
      and(
        inArray(table.id, [...ids]),
        eq(table.ownerId, ownerId),
        isNull(table.deletedAt)
      )
    );

  return new Set(rows.map((row) => row.id));
}

export async function chatForks(
  ownerId: string,
  id: ConversationId
): Promise<Fork[]> {
  const segments = await lineage(id);

  const root = segments.at(-1);

  const origin = root?.parent?.conversationId ?? root?.id ?? id;

  const children = await db
    .select({
      after: table.parentEntryId,
      id: table.id,
      original: table.parentId,
    })
    .from(table)
    .where(
      and(
        eq(table.ownerId, ownerId),
        isNull(table.branch),
        isNull(table.deletedAt),
        or(
          and(eq(table.parentId, origin), isNull(table.parentEntryId)),
          ...segments.map((segment, index) =>
            and(
              eq(table.parentId, segment.id),
              before(segment, segments[index - 1])
            )
          )
        )
      )
    )
    .orderBy(table.id);

  const groups = new Map<string, Group>();

  for (const { after, id: chat, original } of children) {
    if (original === null) {
      continue;
    }

    const key = `${original}:${after}`;

    const group = groups.get(key) ?? { after, branches: [], original };

    groups.set(key, { ...group, branches: [...group.branches, chat] });
  }

  const live = await liveChats(
    ownerId,
    [...groups.values()].map(({ original }) => original)
  );

  return [...groups.values()]
    .map((group) => {
      const on = current(group, segments) ?? id;

      const chats = [...new Set([group.original, ...group.branches, on])]
        .toSorted((a, b) => a - b)
        .flatMap((chat) => {
          if (chat === on) {
            return [id];
          }

          return chat === group.original && !live.has(chat) ? [] : [chat];
        });

      return { after: group.after, chats };
    })
    .filter(({ chats }) => chats.length > 1)
    .toSorted((a, b) => (a.after ?? 0) - (b.after ?? 0));
}
