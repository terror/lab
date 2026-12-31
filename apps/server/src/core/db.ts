import type { ConversationId } from '@earendil-works/pi-durable';
import { createDatabase, schema } from '@lab/db';
import { eq } from 'drizzle-orm';

import { env } from '../env';

export const db = createDatabase(env.DATABASE_URL);

export type Reader = Pick<typeof db, 'select'>;

export type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export async function lockOwner(tx: Transaction, ownerId: string) {
  await tx
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(eq(schema.user.id, ownerId))
    .for('no key update');
}

export async function lockChat(tx: Transaction, id: ConversationId) {
  await tx
    .select({ id: schema.conversation.id })
    .from(schema.conversation)
    .where(eq(schema.conversation.id, id))
    .for('no key update');
}
