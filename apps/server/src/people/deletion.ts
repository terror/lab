import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { schema } from '@lab/db';
import { retireUserDocs } from '@lab/harness';
import { eq } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';

import { accessTurn } from '../account/access';
import { removeConnector } from '../connectors/connections';
import { type Reader, type Transaction, db } from '../core/db';
import { abortChats, harness } from '../core/harness';
import { report } from '../core/report';
import { every } from '../core/turns';
import { destroyComputer } from '../sandbox/service';

const table = schema.accountDeletion;

const DAY_MS = 86_400_000;

const POLL_MS = 3_600_000;

async function ownedChats(client: Reader, ownerId: string) {
  const chats = await client
    .select({ id: schema.conversation.id })
    .from(schema.conversation)
    .where(eq(schema.conversation.ownerId, ownerId));

  return chats.map(({ id }) => id);
}

function retireDocs(ownerId: string) {
  return harness().commit(
    (tx) => retireUserDocs(tx, ownerId),
    BACKGROUND_CONTEXT
  );
}

type Account = { email: string; id: string };

type Options = {
  due?: () => Promise<boolean>;
  forget?: (tx: Transaction) => Promise<void>;
};

const running = new Map<string, { done: Promise<void>; email: string }>();

export function checkNotDeleting(email: string) {
  if ([...running.values()].some((deletion) => deletion.email === email)) {
    throw new HTTPException(409, {
      message: 'Lab is already deleting this person',
    });
  }
}

async function settle(steps: readonly (() => Promise<unknown>)[]) {
  for (const step of steps) {
    await step().catch(report);
  }
}

async function clearAccount(id: string) {
  await Promise.all([destroyComputer(id), retireDocs(id)]);
}

export async function clearDeleted(now = new Date()) {
  const rows = await db.select().from(table);

  await settle(
    rows.map(({ deletedAt, id }) => async () => {
      await clearAccount(id);

      if (now.getTime() - deletedAt.getTime() >= DAY_MS) {
        await db.delete(table).where(eq(table.id, id));
      }
    })
  );
}

export function startClearing() {
  return every(POLL_MS, clearDeleted, { immediately: true });
}

async function purge(
  { email, id: ownerId }: Account,
  forget: Options['forget']
) {
  await abortChats(await ownedChats(db, ownerId));

  const { chats, connectors } = await accessTurn(email, () =>
    db.transaction(async (tx) => {
      await tx
        .select({ id: schema.user.id })
        .from(schema.user)
        .where(eq(schema.user.id, ownerId))
        .for('update');

      const owned = {
        chats: await ownedChats(tx, ownerId),
        connectors: await tx
          .select({ id: schema.connector.id })
          .from(schema.connector)
          .where(eq(schema.connector.ownerId, ownerId)),
      };

      await tx
        .update(schema.conversationDeletion)
        .set({ ownerId: null })
        .where(eq(schema.conversationDeletion.ownerId, ownerId));

      if (owned.chats.length > 0) {
        await tx
          .insert(schema.conversationDeletion)
          .values(owned.chats.map((id) => ({ id, ownerId: null })))
          .onConflictDoNothing();
      }

      await tx.insert(table).values({ id: ownerId }).onConflictDoNothing();

      await tx.delete(schema.user).where(eq(schema.user.id, ownerId));

      await forget?.(tx);

      return owned;
    })
  );

  await settle([
    () => abortChats(chats),
    ...connectors.map(
      ({ id }) =>
        () =>
          removeConnector(id)
    ),
    () => clearAccount(ownerId),
  ]);
}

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
