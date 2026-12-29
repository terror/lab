import { index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

import { ownerId } from './auth';
import { bytea } from './bytea';

export const upload = pgTable(
  'upload',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ownerId: ownerId(),
    mimeType: text('mime_type').notNull(),
    content: bytea('content').notNull(),
    thumbnail: bytea('thumbnail'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => [index('upload_ownerId_idx').on(table.ownerId)]
);
