import { pgTable, primaryKey, text, timestamp } from 'drizzle-orm/pg-core';

import { user } from './auth';

export const milestone = pgTable(
  'milestone',
  {
    ownerId: text('owner_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    name: text('name', { enum: ['app', 'chat', 'run'] }).notNull(),
    reachedAt: timestamp('reached_at').notNull(),
  },
  (table) => [primaryKey({ columns: [table.ownerId, table.name] })]
);
