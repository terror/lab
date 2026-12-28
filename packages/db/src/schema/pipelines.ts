import type { ConversationId, EntryId } from '@earendil-works/pi-durable';
import { integer, pgTable, primaryKey, text } from 'drizzle-orm/pg-core';

import { user } from './auth';
import { conversation } from './conversations';

export const backfillCheckpoint = pgTable(
  'backfill_checkpoint',
  {
    pipeline: text('pipeline').notNull(),
    conversationId: integer('conversation_id')
      .$type<ConversationId>()
      .notNull()
      .references(() => conversation.id, { onDelete: 'cascade' }),
    entryId: integer('entry_id').$type<EntryId>().notNull(),
  },
  (table) => [primaryKey({ columns: [table.pipeline, table.conversationId] })]
);

export const toolUse = pgTable(
  'tool_use',
  {
    ownerId: text('owner_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    tool: text('tool').notNull(),
  },
  (table) => [primaryKey({ columns: [table.ownerId, table.tool] })]
);
