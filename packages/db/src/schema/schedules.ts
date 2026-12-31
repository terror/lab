import type { ConversationId, EntryId } from '@earendil-works/pi-durable';
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

import { ownerId } from './auth';
import { conversation } from './conversations';
import { workspaceId } from './workspace';

export const scheduledTask = pgTable(
  'scheduled_task',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    ownerId: ownerId(),
    workspaceId: workspaceId(),
    conversationId: integer('conversation_id').$type<ConversationId>(),
    title: text('title').notNull(),
    prompt: text('prompt').notNull(),
    cron: text('cron').notNull(),
    timezone: text('timezone').notNull(),
    description: text('description').notNull(),
    enabled: boolean('enabled').notNull().default(true),
    quiet: boolean('quiet').notNull().default(false),
    computer: text('computer', { enum: ['cloud', 'mac'] }),
    nextRunAt: timestamp('next_run_at'),
    lastRunAt: timestamp('last_run_at'),
    lastError: text('last_error'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.conversationId, table.workspaceId],
      foreignColumns: [conversation.id, conversation.workspaceId],
      name: 'scheduled_task_conversation_workspace_fk',
    }).onDelete('set null'),
    index('scheduled_task_ownerId_idx').on(table.ownerId),
    index('scheduled_task_nextRunAt_idx').on(table.nextRunAt),
    index('scheduled_task_conversationId_idx').on(table.conversationId),
  ]
);

export const scheduledRun = pgTable(
  'scheduled_run',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    taskId: integer('task_id').references(() => scheduledTask.id, {
      onDelete: 'set null',
    }),
    ownerId: ownerId(),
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
    check(
      'scheduled_run_reason',
      sql`${table.status} not in ('failed', 'skipped') or ${table.reason} is not null`
    ),
    check(
      'scheduled_run_note',
      sql`${table.status} <> 'quiet' or ${table.note} is not null`
    ),
  ]
);
