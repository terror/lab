import type { EntryId } from '@earendil-works/pi-durable';
import type { LibraryKind } from '@lab/protocol/details';
import {
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

import { ownerId } from './auth';
import { bytea } from './bytea';
import { inConversation } from './conversations';
import { upload } from './uploads';

export const libraryItem = pgTable(
  'library_item',
  {
    id: integer('id').generatedAlwaysAsIdentity().notNull().unique(),
    entryId: integer('entry_id').$type<EntryId>().notNull(),
    position: integer('position').notNull(),
    conversationId: inConversation(),
    ownerId: ownerId(),
    kind: text('kind').$type<LibraryKind>().notNull(),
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
    index('library_item_uploadId_idx').on(table.uploadId),
  ]
);
