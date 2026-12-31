import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { schema } from '@lab/db';
import { and, eq } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';

import { saveMember } from '../account/memberships';
import { closeStreams } from '../chats/event-streams';
import { refreshConnector } from '../connectors/connections';
import { db } from '../core/db';
import { harness } from '../core/harness';
import { conversationOwner } from '../core/records';
import { report } from '../core/report';
import { isAdmin } from '../core/standing';
import { LEGACY_PATH_WORKSPACE } from '../core/workspaces';
import { found } from '../http/found';
import { disconnectMac } from '../sandbox/mac';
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
  disconnectMac(ownerId);

  const computer = await inspectComputer(ownerId);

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

  await saveMember(
    { email, id },
    { invitedBy: admin },
    { allowedByServer: false, monthlyLimit }
  );
}

async function lockOut(
  id: string,
  refusal: string,
  change: { removedAt: Date } | { suspendedAt: Date },
  invitedBy?: string
) {
  const email = await member(id, refusal);

  await saveMember(
    { email, id },
    { invitedBy },
    { ...change, allowedByServer: false }
  );

  await db.delete(schema.session).where(eq(schema.session.userId, id));

  closeStreams(id);

  await Promise.all(
    [stopChats, refreshConnectors, haltComputer].map((stop) =>
      stop(id).catch(report)
    )
  );
}

export function suspend(admin: string, id: string) {
  return lockOut(
    id,
    'The admin can’t be suspended',
    { suspendedAt: new Date() },
    admin
  );
}

export function remove(admin: string, id: string) {
  return lockOut(
    id,
    'The admin can’t be removed',
    { removedAt: new Date() },
    admin
  );
}

export function leave(id: string) {
  return lockOut(id, 'The admin can’t leave Lab', { removedAt: new Date() });
}

export async function restore(
  id: string,
  change: { removedAt: null } | { suspendedAt: null }
) {
  const email = await member(id, 'The admin always has access');

  await skipMissedRuns(id);

  await db
    .update(table)
    .set(change)
    .where(
      and(eq(table.workspaceId, LEGACY_PATH_WORKSPACE), eq(table.email, email))
    );

  void refreshConnectors(id).catch(report);
}
