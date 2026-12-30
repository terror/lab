import { jsonb, pgTable, text, timestamp } from 'drizzle-orm/pg-core';

export const providerCredential = pgTable('provider_credential', {
  providerId: text('provider_id').primaryKey(),
  credential: text('credential').notNull(),
  models: jsonb('models').$type<readonly unknown[]>(),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});
