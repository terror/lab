import { pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

import { user } from './auth';
import { bytea } from './bytea';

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
