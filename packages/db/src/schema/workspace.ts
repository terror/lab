import type { AgentState } from '@earendil-works/pi-durable';
import { sql } from 'drizzle-orm';
import {
  check,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

type ModelKey = { id: string; provider: string };

type DefaultModel = ModelKey & Pick<AgentState, 'thinkingLevel'>;

export const workspace = pgTable(
  'workspace',
  {
    id: integer('id').primaryKey().default(1),
    defaultModel: jsonb('default_model').$type<DefaultModel>(),
    allowedModels: jsonb('allowed_models').$type<ModelKey[]>(),
    imageModel: text('image_model'),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [check('workspace_single', sql`${table.id} = 1`)]
);
