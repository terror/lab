import {
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';

import { ownerId } from './auth';
import { upload } from './uploads';
import { workspaceId } from './workspace';

export const project = pgTable(
  'project',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    ownerId: ownerId(),
    workspaceId: workspaceId(),
    name: text('name').notNull(),
    instructions: text('instructions').notNull().default(''),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    deletedAt: timestamp('deleted_at'),
  },
  (table) => [
    index('project_ownerId_idx').on(table.ownerId),
    unique().on(table.id, table.workspaceId),
  ]
);

export const projectFile = pgTable(
  'project_file',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    projectId: integer('project_id')
      .notNull()
      .references(() => project.id, { onDelete: 'cascade' }),
    ownerId: ownerId(),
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
    index('project_file_uploadId_idx').on(table.uploadId),
  ]
);
