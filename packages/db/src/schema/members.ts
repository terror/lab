import {
  boolean,
  doublePrecision,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
} from 'drizzle-orm/pg-core';

import { user } from './auth';
import { workspaceId } from './workspace';

export const workspaceMember = pgTable(
  'workspace_member',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    workspaceId: workspaceId(),
    email: text('email').notNull(),
    userId: text('user_id').references(() => user.id, { onDelete: 'set null' }),
    role: text('role', { enum: ['admin', 'member'] })
      .default('member')
      .notNull(),
    allowedByServer: boolean('allowed_by_server').default(false).notNull(),
    invitedBy: text('invited_by').references(() => user.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    suspendedAt: timestamp('suspended_at'),
    monthlyLimit: doublePrecision('monthly_limit'),
    removedAt: timestamp('removed_at'),
  },
  (table) => [
    unique().on(table.workspaceId, table.email),
    unique().on(table.workspaceId, table.userId),
  ]
);
