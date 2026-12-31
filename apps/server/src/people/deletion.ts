import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { schema } from '@lab/db';
import { retireUserDocs } from '@lab/harness';
import { eq } from 'drizzle-orm';

import { accessTurn } from '../account/access';
import { removeConnector } from '../connectors/connections';
import { type Reader, type Transaction, db, lockOwner } from '../core/db';
import { abortChats, harness } from '../core/harness';
import { report } from '../core/report';
import { destroyComputer } from '../sandbox/service';

async function ownedChats(client: Reader, ownerId: string) {
  return client
    .select({
      id: schema.conversation.id,
      workspaceId: schema.conversation.workspaceId,
    })
    .from(schema.conversation)
    .where(eq(schema.conversation.ownerId, ownerId));
}

function retireDocs(ownerId: string) {
  return harness().commit(
    (tx) => retireUserDocs(tx, ownerId),
    BACKGROUND_CONTEXT
  );
}

export async function deleteAccount(
  { email, id: ownerId }: { email: string; id: string },
  forget?: (tx: Transaction) => Promise<void>
) {
  const [conversations, connectors] = await Promise.all([
    ownedChats(db, ownerId),
    db
      .select({ id: schema.connector.id })
      .from(schema.connector)
      .where(eq(schema.connector.ownerId, ownerId)),
  ]);

  await abortChats(conversations.map(({ id }) => id));

  await destroyComputer(ownerId);

  for (const { id } of connectors) {
    await removeConnector(id);
  }

  await retireDocs(ownerId);

  const deleted = await accessTurn(email, () =>
    db.transaction(async (tx) => {
      await lockOwner(tx, ownerId);

      const owned = await ownedChats(tx, ownerId);

      await tx
        .update(schema.conversationDeletion)
        .set({ ownerId: null })
        .where(eq(schema.conversationDeletion.ownerId, ownerId));

      if (owned.length > 0) {
        await tx
          .insert(schema.conversationDeletion)
          .values(owned.map((chat) => ({ ...chat, ownerId: null })))
          .onConflictDoNothing();
      }

      await tx.delete(schema.user).where(eq(schema.user.id, ownerId));

      await forget?.(tx);

      return owned.map(({ id }) => id);
    })
  );

  await abortChats(deleted).catch(report);

  await retireDocs(ownerId);
}
