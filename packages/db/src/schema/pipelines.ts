import type { EntryId } from '@earendil-works/pi-durable';
import { index, integer, pgTable, primaryKey, text } from 'drizzle-orm/pg-core';

import { ownerId } from './auth';
import { inConversation } from './conversations';

export const backfillCheckpoint = pgTable(
  'backfill_checkpoint',
  {
    pipeline: text('pipeline').notNull(),
    conversationId: inConversation(),
    entryId: integer('entry_id').$type<EntryId>().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.pipeline, table.conversationId] }),
    index('backfill_checkpoint_conversationId_idx').on(table.conversationId),
  ]
);

export const toolUse = pgTable(
  'tool_use',
  {
    ownerId: ownerId(),
    tool: text('tool').notNull(),
  },
  (table) => [primaryKey({ columns: [table.ownerId, table.tool] })]
);
