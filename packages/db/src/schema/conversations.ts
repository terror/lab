import type { ConversationId, EntryId } from '@earendil-works/pi-durable';
import type { ComputerPlace } from '@lab/protocol/details';
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  customType,
  foreignKey,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
} from 'drizzle-orm/pg-core';

import { ownerId, user } from './auth';
import { project } from './projects';
import { workspaceId } from './workspace';

export const conversation = pgTable(
  'conversation',
  {
    id: integer('id').$type<ConversationId>().primaryKey(),
    ownerId: ownerId(),
    workspaceId: workspaceId(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    lastMessageAt: timestamp('last_message_at').defaultNow().notNull(),
    readAt: timestamp('read_at'),
    title: text('title'),
    pinnedAt: timestamp('pinned_at'),
    deletedAt: timestamp('deleted_at'),
    projectId: integer('project_id'),
    parentId: integer('parent_id').$type<ConversationId>(),
    parentEntryId: integer('parent_entry_id').$type<EntryId>(),
    branch: text('branch', { enum: ['fork', 'side'] }),
    aside: boolean('aside').default(false).notNull(),
    openedInId: integer('opened_in_id').$type<ConversationId>(),
    sharedAt: timestamp('shared_at'),
    agent: text('agent'),
    computer: text('computer').$type<ComputerPlace>(),
    requestId: text('request_id'),
  },
  (table) => [
    foreignKey({
      columns: [table.projectId, table.workspaceId],
      foreignColumns: [project.id, project.workspaceId],
      name: 'conversation_project_workspace_fk',
    }),
    unique().on(table.id, table.workspaceId),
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
    index('conversation_ownerId_requestId_idx').on(
      table.ownerId,
      table.requestId
    ),
  ]
);

export function inConversation() {
  return integer('conversation_id')
    .$type<ConversationId>()
    .notNull()
    .references(() => conversation.id, { onDelete: 'cascade' });
}

export const conversationMember = pgTable(
  'conversation_member',
  {
    conversationId: inConversation(),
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

export const conversationDeletion = pgTable('conversation_deletion', {
  id: integer('id').$type<ConversationId>().primaryKey(),
  ownerId: text('owner_id').references(() => user.id, { onDelete: 'cascade' }),
  workspaceId: workspaceId(),
  deletedAt: timestamp('deleted_at').defaultNow().notNull(),
});

const tsvector = customType<{ data: string }>({
  dataType: () => 'tsvector',
});

export const messageText = pgTable(
  'message_text',
  {
    entryId: integer('entry_id').$type<EntryId>().primaryKey(),
    conversationId: inConversation(),
    ownerId: ownerId(),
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
    index('message_text_createdAt_idx').on(table.createdAt),
  ]
);
