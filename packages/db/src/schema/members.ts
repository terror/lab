import {
  boolean,
  doublePrecision,
  integer,
  pgTable,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

import { user } from './auth';

export const workspaceMember = pgTable('workspace_member', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  email: text('email').notNull().unique(),
  userId: text('user_id')
    .unique()
    .references(() => user.id, { onDelete: 'set null' }),
  allowedByServer: boolean('allowed_by_server').default(false).notNull(),
  invitedBy: text('invited_by').references(() => user.id, {
    onDelete: 'set null',
  }),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  suspendedAt: timestamp('suspended_at'),
  monthlyLimit: doublePrecision('monthly_limit'),
  removedAt: timestamp('removed_at'),
});

// Who was deleted while something of theirs outside Postgres may be left. Their
// account is gone by then, so this can't refer to it.
export const accountDeletion = pgTable('account_deletion', {
  id: text('id').primaryKey(),
  deletedAt: timestamp('deleted_at').notNull().defaultNow(),
});
