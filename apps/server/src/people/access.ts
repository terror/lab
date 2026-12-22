import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { schema } from '@lab/db';
import { eq } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';

import { isAdmin } from '../account/auth';
import { closeStreams } from '../chats/event-streams';
import { refreshConnector } from '../connectors/connections';
import { db } from '../core/db';
import { harness } from '../core/harness';
import { conversationOwner } from '../core/records';
import { found } from '../http/found';
import { inspectComputer, stopComputer } from '../sandbox/service';
import { skipMissedRuns } from '../schedules/service';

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
  const { computer } = await inspectComputer(ownerId);

  if (computer?.state === 'running') {
    await stopComputer(ownerId);
  }
}

async function member(id: string, refusal: string) {
  const [user] = await db
    .select({ email: schema.user.email })
    .from(schema.user)
    .where(eq(schema.user.id, id));

  const { email } = found(user, 'Person not found');

  if (isAdmin({ email })) {
    throw new HTTPException(403, { message: refusal });
  }

  return email.toLowerCase();
}

export async function setLimit(
  admin: string,
  id: string,
  monthlyLimit: number
) {
  const email = await member(id, 'The admin has no limit');

  await db
    .insert(table)
    .values({ email, invitedBy: admin, monthlyLimit })
    .onConflictDoUpdate({ set: { monthlyLimit }, target: table.email });
}

const UNSUSPENDABLE = 'The admin can’t be suspended';

export async function suspend(admin: string, id: string) {
  const email = await member(id, UNSUSPENDABLE);

  const suspendedAt = new Date();

  await db
    .insert(table)
    .values({ email, invitedBy: admin, suspendedAt })
    .onConflictDoUpdate({ set: { suspendedAt }, target: table.email });

  await db.delete(schema.session).where(eq(schema.session.userId, id));

  closeStreams(id);

  await Promise.all(
    [stopChats, refreshConnectors, haltComputer].map((stop) =>
      stop(id).catch(console.error)
    )
  );
}

export async function restore(id: string) {
  const email = await member(id, UNSUSPENDABLE);

  await skipMissedRuns(id);

  await db
    .update(table)
    .set({ suspendedAt: null })
    .where(eq(table.email, email));

  void refreshConnectors(id).catch(console.error);
}
