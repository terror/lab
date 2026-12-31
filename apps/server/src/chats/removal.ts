import type { ConversationId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { and, eq, inArray, max } from 'drizzle-orm';

import type { Reader, Transaction } from '../core/db';
import { purged } from '../core/records';
import { type Segment, clearNames, unshown } from '../transcript/lineage';

const table = schema.conversation;

async function lastShown(reader: Reader, id: ConversationId) {
  const [branch] = await reader
    .select({ entryId: max(table.parentEntryId) })
    .from(table)
    .where(eq(table.parentId, id));

  return branch?.entryId ?? undefined;
}

export async function lockChats(tx: Transaction, segments: readonly Segment[]) {
  await tx
    .select({ id: table.id })
    .from(table)
    .where(
      inArray(
        table.id,
        segments.map((segment) => segment.id)
      )
    )
    .orderBy(table.id)
    .for('update');
}

type ChatTable = {
  [Name in keyof typeof schema]: (typeof schema)[Name] extends {
    conversationId: unknown;
  }
    ? Name
    : never;
}[keyof typeof schema];

type Kept =
  | 'app'
  | 'appHome'
  | 'appMember'
  | 'artifactPin'
  | 'backfillCheckpoint'
  | 'usageEvent';

const detached = { scheduledTask: schema.scheduledTask };

const trimmed = {
  libraryItem: schema.libraryItem,
  messageText: schema.messageText,
};

const cleared = {
  appSource: schema.appSource,
  artifactState: schema.artifactState,
  conversationMember: schema.conversationMember,
  scheduledRun: schema.scheduledRun,
} satisfies {
  [
    Name in Exclude<
      ChatTable,
      Kept | keyof typeof detached | keyof typeof trimmed
    >
  ]: (typeof schema)[Name];
};

async function clearBranched(tx: Transaction, id: ConversationId) {
  await tx
    .update(table)
    .set({ projectId: null, title: null })
    .where(eq(table.id, id));

  for (const held of Object.values(detached)) {
    await tx
      .update(held)
      .set({ conversationId: null })
      .where(eq(held.conversationId, id));
  }

  for (const held of Object.values(cleared)) {
    await tx.delete(held).where(eq(held.conversationId, id));
  }

  const { libraryItem, messageText } = trimmed;

  await clearNames(tx, eq(schema.app.conversationId, id));

  await tx
    .delete(messageText)
    .where(and(eq(messageText.conversationId, id), unshown(messageText)));

  const dropped = await tx
    .delete(libraryItem)
    .where(and(eq(libraryItem.conversationId, id), unshown(libraryItem)))
    .returning({ uploadId: libraryItem.uploadId });

  return dropped.flatMap(({ uploadId }) => uploadId ?? []);
}

export async function removeChat(
  tx: Transaction,
  id: ConversationId
): Promise<string[]> {
  if ((await lastShown(tx, id)) !== undefined) {
    return clearBranched(tx, id);
  }

  const { libraryItem } = trimmed;

  const items = await tx
    .select({ uploadId: libraryItem.uploadId })
    .from(libraryItem)
    .where(eq(libraryItem.conversationId, id));

  const attached = items.flatMap(({ uploadId }) => uploadId ?? []);

  const [row] = await tx
    .delete(table)
    .where(eq(table.id, id))
    .returning({ entryId: table.parentEntryId, parentId: table.parentId });

  if (!row || row.parentId === null || row.entryId === null) {
    return attached;
  }

  const [parent] = await tx
    .select({ id: table.id })
    .from(table)
    .where(and(eq(table.id, row.parentId), purged(table.id)));

  return parent
    ? [...attached, ...(await removeChat(tx, parent.id))]
    : attached;
}
