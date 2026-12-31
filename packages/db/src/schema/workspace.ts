import type { AgentState } from '@earendil-works/pi-durable';
import { integer, jsonb, pgTable, text, timestamp } from 'drizzle-orm/pg-core';

type ModelKey = { id: string; provider: string };

type DefaultModel = ModelKey & Pick<AgentState, 'thinkingLevel'>;

export const workspace = pgTable('workspace', {
  id: integer('id').primaryKey(),
  name: text('name').notNull(),
  defaultModel: jsonb('default_model').$type<DefaultModel>(),
  allowedModels: jsonb('allowed_models').$type<ModelKey[]>(),
  imageModel: text('image_model'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});

export function workspaceId() {
  return integer('workspace_id')
    .notNull()
    .$default(() => 1)
    .references(() => workspace.id);
}
