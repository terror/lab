import type { ConversationId, EntryId } from '@earendil-works/pi-durable';
import {
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

import { ownerId, user } from './auth';
import { conversation, inConversation } from './conversations';
import { project } from './projects';
import { workspaceId } from './workspace';

export const app = pgTable(
  'app',
  {
    conversationId: integer('conversation_id')
      .$type<ConversationId>()
      .notNull(),
    workspaceId: workspaceId(),
    artifactId: text('artifact_id').notNull(),
    ownerId: ownerId(),
    entryId: integer('entry_id').$type<EntryId>().notNull(),
    title: text('title').notNull(),
    updatedAt: timestamp('updated_at').notNull(),
    deletedAt: timestamp('deleted_at'),
  },
  (table) => [
    primaryKey({ columns: [table.conversationId, table.artifactId] }),
    foreignKey({
      columns: [table.conversationId, table.workspaceId],
      foreignColumns: [conversation.id, conversation.workspaceId],
      name: 'app_conversation_workspace_fk',
    }).onDelete('cascade'),
    index('app_ownerId_updatedAt_idx').on(table.ownerId, table.updatedAt),
  ]
);

export type HomeRoom = { height: number; width: number };

export type HomeSpot = HomeRoom & { x: number; y: number };

export const appHome = pgTable(
  'app_home',
  {
    conversationId: inConversation(),
    artifactId: text('artifact_id').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    addedAt: timestamp('added_at').notNull().defaultNow(),
    position: integer('position'),
    size: jsonb('size').$type<HomeRoom>(),
    phone: jsonb('phone').$type<HomeSpot>(),
    wide: jsonb('wide').$type<HomeSpot>(),
  },
  (table) => [
    primaryKey({
      columns: [table.userId, table.conversationId, table.artifactId],
    }),
  ]
);

export const appMember = pgTable(
  'app_member',
  {
    conversationId: inConversation(),
    artifactId: text('artifact_id').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    joinedAt: timestamp('joined_at').notNull().defaultNow(),
  },
  (table) => [
    primaryKey({
      columns: [table.conversationId, table.artifactId, table.userId],
    }),
    index('app_member_userId_idx').on(table.userId),
  ]
);

export const artifactState = pgTable(
  'artifact_state',
  {
    conversationId: inConversation(),
    artifactId: text('artifact_id').notNull(),
    key: text('key').notNull(),
    ownerId: ownerId(),
    value: text('value').notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.conversationId, table.artifactId, table.key],
    }),
    index('artifact_state_ownerId_idx').on(table.ownerId),
  ]
);

export const appSource = pgTable(
  'app_source',
  {
    conversationId: inConversation(),
    artifactId: text('artifact_id').notNull(),
    name: text('name').notNull(),
    ownerId: ownerId(),
    url: text('url').notNull(),
    minutes: integer('minutes').notNull(),
    value: text('value'),
    error: text('error'),
    readAt: timestamp('read_at'),
    triedAt: timestamp('tried_at'),
  },
  (table) => [
    primaryKey({
      columns: [table.conversationId, table.artifactId, table.name],
    }),
    index('app_source_ownerId_idx').on(table.ownerId),
  ]
);

export const artifactPin = pgTable(
  'artifact_pin',
  {
    conversationId: integer('conversation_id')
      .$type<ConversationId>()
      .notNull(),
    workspaceId: workspaceId(),
    artifactId: text('artifact_id').notNull(),
    ownerId: ownerId(),
    projectId: integer('project_id'),
    seenVersion: integer('seen_version'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.conversationId, table.artifactId] }),
    foreignKey({
      columns: [table.conversationId, table.workspaceId],
      foreignColumns: [conversation.id, conversation.workspaceId],
      name: 'artifact_pin_conversation_workspace_fk',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.projectId, table.workspaceId],
      foreignColumns: [project.id, project.workspaceId],
      name: 'artifact_pin_project_workspace_fk',
    }).onDelete('cascade'),
    index('artifact_pin_ownerId_idx').on(table.ownerId),
  ]
);
