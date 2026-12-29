import { index, pgTable, text, timestamp } from 'drizzle-orm/pg-core';

import { session } from './auth';

export const pushSubscription = pgTable(
  'push_subscription',
  {
    endpoint: text('endpoint').primaryKey(),
    sessionId: text('session_id')
      .notNull()
      .references(() => session.id, { onDelete: 'cascade' }),
    auth: text('auth').notNull(),
    p256dh: text('p256dh').notNull(),
    told: text('told').array(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => [index('push_subscription_sessionId_idx').on(table.sessionId)]
);
