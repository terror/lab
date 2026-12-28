import type { ConversationId, EntryId } from '@earendil-works/pi-durable';
import {
  doublePrecision,
  index,
  integer,
  pgTable,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

import { user } from './auth';

export const usageEvent = pgTable(
  'usage_event',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    entryId: integer('entry_id').$type<EntryId>().unique(),
    kind: text('kind', {
      enum: [
        'artifact',
        'compaction',
        'dictation',
        'image',
        'memory',
        'response',
        'status',
        'title',
        'web',
      ],
    })
      .default('response')
      .notNull(),
    conversationId: integer('conversation_id').$type<ConversationId>(),
    ownerId: text('owner_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull(),
    model: text('model').notNull(),
    createdAt: timestamp('created_at').notNull(),
    input: integer('input').notNull(),
    output: integer('output').notNull(),
    cacheRead: integer('cache_read').notNull(),
    cacheWrite: integer('cache_write').notNull(),
    cost: doublePrecision('cost').notNull(),
  },
  (table) => [
    index('usage_event_conversationId_idx').on(table.conversationId),
    index('usage_event_ownerId_createdAt_idx').on(
      table.ownerId,
      table.createdAt
    ),
  ]
);

export const spendBudget = pgTable('spend_budget', {
  ownerId: text('owner_id')
    .primaryKey()
    .references(() => user.id, { onDelete: 'cascade' }),
  monthlyLimit: doublePrecision('monthly_limit').notNull(),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});
