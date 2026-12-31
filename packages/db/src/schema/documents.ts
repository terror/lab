import type { EntryId } from '@earendil-works/pi-durable';
import {
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';

import { ownerId, user } from './auth';
import { upload } from './uploads';
import { workspaceId } from './workspace';

export const document = pgTable(
  'document',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ownerId: ownerId(),
    workspaceId: workspaceId(),
    entryId: integer('entry_id').$type<EntryId>().notNull(),
    position: integer('position').notNull(),
    name: text('name').notNull(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => [
    unique().on(table.entryId, table.position),
    index('document_ownerId_idx').on(table.ownerId),
  ]
);

export const documentVersion = pgTable(
  'document_version',
  {
    documentId: uuid('document_id')
      .notNull()
      .references(() => document.id, { onDelete: 'cascade' }),
    number: integer('number').notNull(),
    uploadId: uuid('upload_id')
      .notNull()
      .references(() => upload.id, { onDelete: 'cascade' }),
    authorId: text('author_id').references(() => user.id, {
      onDelete: 'set null',
    }),
    session: uuid('session'),
    savedAt: timestamp('saved_at').notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.documentId, table.number] }),
    index('document_version_uploadId_idx').on(table.uploadId),
  ]
);
