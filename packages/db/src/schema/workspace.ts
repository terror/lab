import { sql } from 'drizzle-orm';
import {
  check,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

import { user } from './auth';

export const workspaceMember = pgTable('workspace_member', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  email: text('email').notNull().unique(),
  invitedBy: text('invited_by').references(() => user.id, {
    onDelete: 'set null',
  }),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  suspendedAt: timestamp('suspended_at'),
  monthlyLimit: doublePrecision('monthly_limit'),
  removedAt: timestamp('removed_at'),
});

type ModelKey = { id: string; provider: string };

export const workspace = pgTable(
  'workspace',
  {
    id: integer('id').primaryKey().default(1),
    defaultModelProvider: text('default_model_provider'),
    defaultModelId: text('default_model_id'),
    defaultThinkingLevel: text('default_thinking_level', {
      enum: ['off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'],
    }),
    allowedModels: jsonb('allowed_models').$type<ModelKey[]>(),
    imageModel: text('image_model'),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [check('workspace_single', sql`${table.id} = 1`)]
);
