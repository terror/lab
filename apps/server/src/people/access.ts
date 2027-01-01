import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { schema } from '@lab/db';
import { and, eq, isNotNull } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';

import { access, accessTurn } from '../account/access';
import { removeLink } from '../account/passwords';
import { refreshConnector } from '../connectors/connections';
import { db } from '../core/db';
import { harness } from '../core/harness';
import { conversationOwner } from '../core/records';
import { report } from '../core/report';
import { accountAddress, emailAllowed, isAdmin } from '../core/standing';
import { env } from '../env';
import { found } from '../http/found';
import { closeStreams } from '../http/user-streams';
import { disconnectMac } from '../sandbox/mac';
import { inspectComputer, stopComputer } from '../sandbox/service';
import { skipMissedRuns } from '../schedules/service';
import { checkNotDeleting } from './deletion';

const table = schema.workspaceMember;

async function stopChats(ownerId: string) {
  const { tasks } = await harness().inspect(BACKGROUND_CONTEXT);

  const ids = new Set(tasks.map(({ record }) => record.conversationId));

  await Promise.all(
    [...ids].map(async (id) => {
      if ((await conversationOwner(id)) === ownerId) {
        const conversation = await harness().conversation(
          id,
          BACKGROUND_CONTEXT
        );

        await conversation?.abort(BACKGROUND_CONTEXT, { background: true });
      }
    })
  );
}

async function refreshConnectors(ownerId: string) {
  const connectors = await db
    .select({ id: schema.connector.id, ownerId: schema.connector.ownerId })
    .from(schema.connector)
    .where(eq(schema.connector.ownerId, ownerId));

  await Promise.all(connectors.map(refreshConnector));
}

async function haltComputer(ownerId: string) {
  disconnectMac(ownerId);

  const computer = await inspectComputer(ownerId);

  if (computer?.state === 'running') {
    await stopComputer(ownerId);
  }
}

async function member(id: string, refusal: string) {
  const [user] = await db
    .select({ email: accountAddress })
    .from(schema.user)
    .where(eq(schema.user.id, id));

  const { email } = found(user, 'Person not found');

  if (isAdmin({ email })) {
    throw new HTTPException(403, { message: refusal });
  }

  return email;
}

async function memberTurn(
  id: string,
  refusal: string,
  task: (email: string) => Promise<void>
) {
  await accessTurn(await member(id, refusal), async () => {
    const email = await member(id, refusal);

    if ((await access({ email, emailVerified: true })) === 'uninvited') {
      throw new HTTPException(404, { message: 'Person not found' });
    }

    await task(email);
  });
}

async function saveMember(
  email: string,
  change: Partial<typeof table.$inferInsert>
) {
  await db
    .insert(table)
    .values({ allowedByServer: true, email, ...change })
    .onConflictDoUpdate({ set: change, target: table.email });
}

export function setLimit(id: string, monthlyLimit: number) {
  return memberTurn(id, 'The admin has no limit', (email) =>
    saveMember(email, { monthlyLimit })
  );
}

async function lockOut(
  id: string,
  refusal: string,
  change: { removedAt: Date } | { suspendedAt: Date }
) {
  await memberTurn(id, refusal, async (email) => {
    await saveMember(email, change);

    await db.transaction(async (tx) => {
      await removeLink(tx, email);
      await tx.delete(schema.session).where(eq(schema.session.userId, id));
    });
  });

  closeStreams(id);

  await Promise.all(
    [stopChats, refreshConnectors, haltComputer].map((stop) =>
      stop(id).catch(report)
    )
  );
}

export function suspend(id: string) {
  return lockOut(id, 'The admin can’t be suspended', {
    suspendedAt: new Date(),
  });
}

export function remove(id: string) {
  return lockOut(id, 'The admin can’t be removed', { removedAt: new Date() });
}

export function leave(id: string) {
  return lockOut(id, 'The admin can’t leave Lab', { removedAt: new Date() });
}

export async function letBackIn(id: string, change: () => Promise<unknown>) {
  await skipMissedRuns(id);

  await change();

  void refreshConnectors(id).catch(report);
}

export async function restore(
  id: string,
  change: { removedAt: null } | { suspendedAt: null }
) {
  const refusal = 'The admin always has access';

  await accessTurn(await member(id, refusal), async () => {
    const email = await member(id, refusal);

    checkNotDeleting(email);

    const listed = emailAllowed(email, env.LAB_ALLOWED_EMAILS);

    const ended = 'removedAt' in change ? table.removedAt : table.suspendedAt;

    await letBackIn(id, () =>
      db
        .update(table)
        .set(listed ? change : { ...change, allowedByServer: false })
        .where(and(eq(table.email, email), isNotNull(ended)))
    );
  });
}
