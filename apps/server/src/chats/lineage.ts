import type { ConversationId, EntryId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { eq } from 'drizzle-orm';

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
