import type { SavedToolChoice } from '@lab/protocol/connectors';
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

import { ownerId } from './auth';
import { workspaceId } from './workspace';

export const connector = pgTable(
  'connector',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    ownerId: ownerId(),
    workspaceId: workspaceId(),
    name: text('name').notNull(),
    slug: text('slug'),
    url: text('url').notNull(),
    enabled: boolean('enabled').notNull().default(true),
    trustReadOnly: boolean('trust_read_only').notNull().default(false),
    toolChoices: jsonb('tool_choices')
      .$type<Record<string, SavedToolChoice>>()
      .notNull()
      .default({}),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => [index('connector_ownerId_idx').on(table.ownerId)]
);

export const connectorAuth = pgTable('connector_auth', {
  connectorId: integer('connector_id')
    .primaryKey()
    .references(() => connector.id, { onDelete: 'cascade' }),
  state: text('state').notNull(),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});
