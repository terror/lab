import type { ConversationId, EntryId } from '@earendil-works/pi-durable';
import {
  doublePrecision,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

import { ownerId } from './auth';
import { workspaceId } from './workspace';

export const usageEvent = pgTable(
  'usage_event',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    entryId: integer('entry_id').$type<EntryId>().unique(),
    kind: text('kind', {
      enum: [
        'alert',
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
    ownerId: ownerId(),
    workspaceId: workspaceId(),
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

export const spendBudget = pgTable(
  'spend_budget',
  {
    ownerId: ownerId(),
    workspaceId: workspaceId(),
    monthlyLimit: doublePrecision('monthly_limit').notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [primaryKey({ columns: [table.ownerId, table.workspaceId] })]
);
