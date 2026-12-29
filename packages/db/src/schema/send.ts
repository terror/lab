import { pgTable, text, timestamp } from 'drizzle-orm/pg-core';

import { user } from './auth';

export const sendKey = pgTable('send_key', {
  ownerId: text('owner_id')
    .primaryKey()
    .references(() => user.id, { onDelete: 'cascade' }),
  hash: text('hash').notNull().unique(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  usedAt: timestamp('used_at'),
});
