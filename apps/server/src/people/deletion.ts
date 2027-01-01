import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { schema } from '@lab/db';
import { retireUserDocs } from '@lab/harness';
import { eq } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';

import { accessTurn } from '../account/access';
import { removeConnector } from '../connectors/connections';
import { type Reader, type Transaction, db, lockOwner } from '../core/db';
import { abortChats, harness } from '../core/harness';
import { report } from '../core/report';
import { destroyComputer } from '../sandbox/service';

async function ownedChats(client: Reader, ownerId: string) {
  return client
    .select({ id: schema.conversation.id })
    .from(schema.conversation)
    .where(eq(schema.conversation.ownerId, ownerId));
}

function retireDocs(ownerId: string) {
  return harness().commit(
    (tx) => retireUserDocs(tx, ownerId),
    BACKGROUND_CONTEXT
  );
}

type Account = { email: string; id: string };

type Options = {
  // Whether to go ahead, asked when nothing else can change their access.
  due?: () => Promise<boolean>;
  forget?: (tx: Transaction) => Promise<void>;
};

const running = new Map<string, { done: Promise<void>; email: string }>();

// By address, since accounts that differ only in capitals share their access.
export function checkNotDeleting(email: string) {
  if ([...running.values()].some((deletion) => deletion.email === email)) {
    throw new HTTPException(409, {
      message: 'Lab is already deleting this person',
    });
  }
}

async function purge(
  { email, id: ownerId }: Account,
  forget: Options['forget']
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
          .values(owned.map(({ id }) => ({ id, ownerId: null })))
          .onConflictDoNothing();
      }

      await tx.delete(schema.user).where(eq(schema.user.id, ownerId));

      await forget?.(tx);

      return owned.map(({ id }) => id);
    })
  );

  // Until now the person could still use Lab, so clear what they wrote since.
  await abortChats(deleted).catch(report);

  await retireDocs(ownerId);

  await destroyComputer(ownerId).catch(report);
}

// This decides in the person's turn and then deletes outside it, since stopping
// their computer can take a while. `checkNotDeleting` keeps them from being
// restored in between.
export async function deleteAccount(
  account: Account,
  { due, forget }: Options = {}
) {
  const { id } = account;

  const started = await accessTurn(account.email, async () => {
    if (!running.has(id)) {
      if (due && !(await due())) {
        return undefined;
      }

      running.set(id, {
        done: purge(account, forget).finally(() => running.delete(id)),
        email: account.email.toLowerCase(),
      });
    }

    return running.get(id);
  });

  await started?.done;

  return started !== undefined;
}
