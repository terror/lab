import {
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

import { workspaceId } from './workspace';

export const providerCredential = pgTable(
  'provider_credential',
  {
    workspaceId: workspaceId(),
    providerId: text('provider_id').notNull(),
    credential: text('credential').notNull(),
    models: jsonb('models').$type<readonly unknown[]>(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [primaryKey({ columns: [table.workspaceId, table.providerId] })]
);
