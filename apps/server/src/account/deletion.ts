import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { schema } from '@lab/db';
import { retireUserDocs } from '@lab/harness';
import { eq } from 'drizzle-orm';

import { removeConnector } from '../connectors/connections';
import { type Reader, type Transaction, db, lockOwner } from '../core/db';
import { harness } from '../core/harness';
import { destroyComputer } from '../sandbox/service';

async function ownedChats(client: Reader, ownerId: string) {
  return client
    .select({ id: schema.conversation.id })
    .from(schema.conversation)
    .where(eq(schema.conversation.ownerId, ownerId));
}

export async function deleteAccount(
  ownerId: string,
  forget?: (tx: Transaction) => Promise<void>
) {
  const [conversations, connectors] = await Promise.all([
    ownedChats(db, ownerId),
    db
      .select({ id: schema.connector.id })
      .from(schema.connector)
      .where(eq(schema.connector.ownerId, ownerId)),
  ]);

  for (const { id } of conversations) {
    await (
      await harness().conversation(id, BACKGROUND_CONTEXT)
    )?.abort(BACKGROUND_CONTEXT);
  }

  await destroyComputer(ownerId);

  for (const { id } of connectors) {
    await removeConnector(id);
  }

  await harness().commit(
    (tx) => retireUserDocs(tx, ownerId),
    BACKGROUND_CONTEXT
  );

  await db.transaction(async (tx) => {
    await lockOwner(tx, ownerId);

    const deleted = await ownedChats(tx, ownerId);

    await tx
      .update(schema.conversationDeletion)
      .set({ ownerId: null })
      .where(eq(schema.conversationDeletion.ownerId, ownerId));

    if (deleted.length > 0) {
      await tx
        .insert(schema.conversationDeletion)
        .values(deleted.map(({ id }) => ({ id, ownerId: null })))
        .onConflictDoNothing();
    }

    await tx.delete(schema.user).where(eq(schema.user.id, ownerId));

    await forget?.(tx);
  });
}
