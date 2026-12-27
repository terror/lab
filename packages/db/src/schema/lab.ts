import type { ConversationId, EntryId } from '@earendil-works/pi-durable';
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  customType,
  doublePrecision,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

import { session, user } from './auth';

export const workspaceMember = pgTable('workspace_member', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  email: text('email').notNull().unique(),
  invitedBy: text('invited_by').references(() => user.id, {
    onDelete: 'set null',
  }),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  suspendedAt: timestamp('suspended_at'),
  monthlyLimit: doublePrecision('monthly_limit'),
  removedAt: timestamp('removed_at'),
});

export const workspace = pgTable(
  'workspace',
  {
    id: integer('id').primaryKey().default(1),
    defaultModelProvider: text('default_model_provider'),
    defaultModelId: text('default_model_id'),
    defaultThinkingLevel: text('default_thinking_level', {
      enum: ['off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'],
    }),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [check('workspace_single', sql`${table.id} = 1`)]
);

export const project = pgTable(
  'project',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    ownerId: text('owner_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    instructions: text('instructions').notNull().default(''),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    deletedAt: timestamp('deleted_at'),
  },
  (table) => [index('project_ownerId_idx').on(table.ownerId)]
);

export const conversation = pgTable(
  'conversation',
  {
    id: integer('id').$type<ConversationId>().primaryKey(),
    ownerId: text('owner_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    lastMessageAt: timestamp('last_message_at').defaultNow().notNull(),
    readAt: timestamp('read_at'),
    title: text('title'),
    pinnedAt: timestamp('pinned_at'),
    deletedAt: timestamp('deleted_at'),
    projectId: integer('project_id').references(() => project.id),
    parentId: integer('parent_id').$type<ConversationId>(),
    parentEntryId: integer('parent_entry_id').$type<EntryId>(),
    sharedAt: timestamp('shared_at'),
  },
  (table) => [
    check(
      'conversation_parent_check',
      sql`${table.parentEntryId} is null or ${table.parentId} is not null`
    ),
    index('conversation_parentId_parentEntryId_idx').on(
      table.parentId,
      table.parentEntryId
    ),
    index('conversation_projectId_lastMessageAt_idx').on(
      table.projectId,
      table.lastMessageAt
    ),
    index('conversation_ownerId_createdAt_idx').on(
      table.ownerId,
      table.createdAt
    ),
    index('conversation_ownerId_lastMessageAt_idx').on(
      table.ownerId,
      table.lastMessageAt
    ),
  ]
);

export const conversationMember = pgTable(
  'conversation_member',
  {
    conversationId: integer('conversation_id')
      .$type<ConversationId>()
      .notNull()
      .references(() => conversation.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    joinedAt: timestamp('joined_at').notNull().defaultNow(),
    readAt: timestamp('read_at'),
  },
  (table) => [
    primaryKey({ columns: [table.conversationId, table.userId] }),
    index('conversation_member_userId_idx').on(table.userId),
  ]
);

export const connector = pgTable(
  'connector',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    ownerId: text('owner_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    slug: text('slug'),
    url: text('url').notNull(),
    enabled: boolean('enabled').notNull().default(true),
    trustReadOnly: boolean('trust_read_only').notNull().default(false),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => [index('connector_ownerId_idx').on(table.ownerId)]
);

export const connectorAuth = pgTable('connector_auth', {
  connectorId: integer('connector_id')
    .primaryKey()
    .references(() => connector.id, { onDelete: 'cascade' }),
  state: text('state').notNull(),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});

export const providerCredential = pgTable('provider_credential', {
  providerId: text('provider_id').primaryKey(),
  credential: text('credential').notNull(),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});

export const usageEvent = pgTable(
  'usage_event',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    entryId: integer('entry_id').$type<EntryId>().unique(),
    kind: text('kind', {
      enum: [
        'artifact',
        'compaction',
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
    conversationId: integer('conversation_id')
      .$type<ConversationId>()
      .notNull(),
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

const bytea = customType<{ data: Uint8Array; driverData: Uint8Array }>({
  dataType: () => 'bytea',
});

export const upload = pgTable('upload', {
  id: uuid('id').primaryKey().defaultRandom(),
  ownerId: text('owner_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  mimeType: text('mime_type').notNull(),
  content: bytea('content').notNull(),
  thumbnail: bytea('thumbnail'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const app = pgTable(
  'app',
  {
    conversationId: integer('conversation_id')
      .$type<ConversationId>()
      .notNull()
      .references(() => conversation.id, { onDelete: 'cascade' }),
    artifactId: text('artifact_id').notNull(),
    ownerId: text('owner_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    entryId: integer('entry_id').$type<EntryId>().notNull(),
    title: text('title').notNull(),
    updatedAt: timestamp('updated_at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.conversationId, table.artifactId] }),
    index('app_ownerId_updatedAt_idx').on(table.ownerId, table.updatedAt),
  ]
);

export const libraryItem = pgTable(
  'library_item',
  {
    id: integer('id').generatedAlwaysAsIdentity().notNull().unique(),
    entryId: integer('entry_id').$type<EntryId>().notNull(),
    position: integer('position').notNull(),
    conversationId: integer('conversation_id')
      .$type<ConversationId>()
      .notNull()
      .references(() => conversation.id, { onDelete: 'cascade' }),
    ownerId: text('owner_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    kind: text('kind', { enum: ['file', 'image'] }).notNull(),
    name: text('name').notNull(),
    mimeType: text('mime_type').notNull(),
    size: integer('size').notNull(),
    preview: text('preview'),
    content: bytea('content').notNull(),
    uploadId: uuid('upload_id').references(() => upload.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.entryId, table.position] }),
    index('library_item_conversationId_idx').on(table.conversationId),
    index('library_item_ownerId_createdAt_idx').on(
      table.ownerId,
      table.createdAt
    ),
  ]
);

export const projectFile = pgTable(
  'project_file',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    projectId: integer('project_id')
      .notNull()
      .references(() => project.id, { onDelete: 'cascade' }),
    ownerId: text('owner_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    content: text('content').notNull(),
    uploadId: uuid('upload_id').references(() => upload.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => [
    index('project_file_projectId_idx').on(table.projectId),
    index('project_file_ownerId_idx').on(table.ownerId),
  ]
);

export const conversationDeletion = pgTable('conversation_deletion', {
  id: integer('id').$type<ConversationId>().primaryKey(),
  ownerId: text('owner_id').references(() => user.id, { onDelete: 'cascade' }),
  deletedAt: timestamp('deleted_at').defaultNow().notNull(),
});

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

const tsvector = customType<{ data: string }>({
  dataType: () => 'tsvector',
});

export const messageText = pgTable(
  'message_text',
  {
    entryId: integer('entry_id').$type<EntryId>().primaryKey(),
    conversationId: integer('conversation_id')
      .$type<ConversationId>()
      .notNull()
      .references(() => conversation.id, { onDelete: 'cascade' }),
    ownerId: text('owner_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    role: text('role', { enum: ['assistant', 'user'] }).notNull(),
    text: text('text').notNull(),
    createdAt: timestamp('created_at').notNull(),
    search: tsvector('search')
      .notNull()
      .generatedAlwaysAs(sql`to_tsvector('english', "text")`),
  },
  (table) => [
    index('message_text_search_idx').using('gin', table.search),
    index('message_text_conversationId_idx').on(
      table.conversationId,
      table.entryId
    ),
  ]
);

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

export const artifactState = pgTable(
  'artifact_state',
  {
    conversationId: integer('conversation_id')
      .$type<ConversationId>()
      .notNull()
      .references(() => conversation.id, { onDelete: 'cascade' }),
    artifactId: text('artifact_id').notNull(),
    key: text('key').notNull(),
    ownerId: text('owner_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    value: text('value').notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.conversationId, table.artifactId, table.key],
    }),
    index('artifact_state_ownerId_idx').on(table.ownerId),
  ]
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

export const artifactPin = pgTable(
  'artifact_pin',
  {
    conversationId: integer('conversation_id')
      .$type<ConversationId>()
      .notNull()
      .references(() => conversation.id, { onDelete: 'cascade' }),
    artifactId: text('artifact_id').notNull(),
    ownerId: text('owner_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    projectId: integer('project_id').references(() => project.id, {
      onDelete: 'cascade',
    }),
    seenVersion: integer('seen_version'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.conversationId, table.artifactId] }),
    index('artifact_pin_ownerId_idx').on(table.ownerId),
  ]
);

export const pushSubscription = pgTable(
  'push_subscription',
  {
    endpoint: text('endpoint').primaryKey(),
    sessionId: text('session_id')
      .notNull()
      .references(() => session.id, { onDelete: 'cascade' }),
    auth: text('auth').notNull(),
    p256dh: text('p256dh').notNull(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => [index('push_subscription_sessionId_idx').on(table.sessionId)]
);
