import type { ConversationId, EntryId } from '@earendil-works/pi-durable';
import {
  boolean,
  index,
  integer,
  pgTable,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

import { user } from './auth';
import { conversation } from './conversations';

export const scheduledTask = pgTable(
  'scheduled_task',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    ownerId: text('owner_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    conversationId: integer('conversation_id')
      .$type<ConversationId>()
      .references(() => conversation.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    prompt: text('prompt').notNull(),
    cron: text('cron').notNull(),
    timezone: text('timezone').notNull(),
    description: text('description').notNull(),
    enabled: boolean('enabled').notNull().default(true),
    quiet: boolean('quiet').notNull().default(false),
    nextRunAt: timestamp('next_run_at'),
    lastRunAt: timestamp('last_run_at'),
    lastError: text('last_error'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => [
    index('scheduled_task_ownerId_idx').on(table.ownerId),
    index('scheduled_task_nextRunAt_idx').on(table.nextRunAt),
  ]
);

export const scheduledRun = pgTable(
  'scheduled_run',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    taskId: integer('task_id')
      .notNull()
      .references(() => scheduledTask.id, { onDelete: 'cascade' }),
    ownerId: text('owner_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    conversationId: integer('conversation_id')
      .$type<ConversationId>()
      .references(() => conversation.id, { onDelete: 'cascade' }),
    requestId: text('request_id').notNull().unique(),
    status: text('status', {
      enum: ['done', 'failed', 'quiet', 'running', 'skipped'],
    })
      .notNull()
      .default('running'),
    quiet: boolean('quiet').notNull(),
    reported: boolean('reported').notNull(),
    note: text('note'),
    reason: text('reason'),
    entryId: integer('entry_id').$type<EntryId>(),
    answerId: integer('answer_id').$type<EntryId>(),
    startedAt: timestamp('started_at').notNull().defaultNow(),
  },
  (table) => [
    index('scheduled_run_taskId_idx').on(table.taskId, table.id),
    index('scheduled_run_conversationId_idx').on(table.conversationId),
    index('scheduled_run_ownerId_idx').on(table.ownerId),
  ]
);
