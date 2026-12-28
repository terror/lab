import type { ConversationId, EntryId } from '@earendil-works/pi-durable';
import {
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

import { user } from './auth';
import { conversation } from './conversations';
import { project } from './projects';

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
