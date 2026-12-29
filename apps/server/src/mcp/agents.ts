import { schema } from '@lab/db';
import { and, desc, eq, gt, isNull, max } from 'drizzle-orm';
import { createMiddleware } from 'hono/factory';
import { HTTPException } from 'hono/http-exception';

import { challenge, digest } from '../account/agent-sign-in';
import { requireAccess } from '../account/auth';
import { db } from '../core/db';
import type { Caller } from './tool';

const {
  oauthAccessToken: access,
  oauthClient: client,
  oauthConsent: consent,
  oauthRefreshToken: refresh,
} = schema;

const NAME_LENGTH = 100;

export async function listAgents(userId: string) {
  return db
    .select({
      changes: consent.changes,
      connectedAt: consent.createdAt,
      id: consent.clientId,
      name: client.name,
      usedAt: max(access.createdAt),
    })
    .from(consent)
    .innerJoin(client, eq(client.clientId, consent.clientId))
    .leftJoin(
      access,
      and(
        eq(access.clientId, consent.clientId),
        eq(access.userId, consent.userId)
      )
    )
    .where(eq(consent.userId, userId))
    .groupBy(consent.id, client.id)
    .orderBy(desc(consent.createdAt), consent.id);
}

export async function allowChanges(
  userId: string,
  id: string,
  changes: boolean
) {
  const rows = await db
    .update(consent)
    .set({ changes })
    .where(and(eq(consent.clientId, id), eq(consent.userId, userId)))
    .returning({ id: consent.id });

  return rows.length > 0;
}

export function disconnectAgent(userId: string, id: string) {
  return db.transaction(async (tx) => {
    const removed = await tx
      .delete(consent)
      .where(and(eq(consent.clientId, id), eq(consent.userId, userId)))
      .returning({ id: consent.id });

    if (removed.length === 0) {
      return false;
    }

    for (const table of [access, refresh]) {
      await tx
        .delete(table)
        .where(and(eq(table.clientId, id), eq(table.userId, userId)));
    }

    return true;
  });
}

async function tokenCaller(token: string): Promise<Caller | undefined> {
  const [row] = await db
    .select({ changes: consent.changes, name: client.name, user: schema.user })
    .from(access)
    .innerJoin(schema.user, eq(schema.user.id, access.userId))
    .innerJoin(client, eq(client.clientId, access.clientId))
    .innerJoin(
      consent,
      and(
        eq(consent.clientId, access.clientId),
        eq(consent.userId, access.userId)
      )
    )
    .where(
      and(
        eq(access.token, digest(token)),
        gt(access.expiresAt, new Date()),
        isNull(access.revoked)
      )
    )
    .orderBy(consent.changes)
    .limit(1);

  return (
    row && {
      agent: row.name?.trim().slice(0, NAME_LENGTH) || 'A coding agent',
      changes: row.changes,
      user: row.user,
    }
  );
}

export const requireAgent = createMiddleware<{ Variables: { caller: Caller } }>(
  async (c, next) => {
    const [, token] =
      /^Bearer (\S+)$/i.exec(c.req.header('authorization') ?? '') ?? [];

    const caller = token === undefined ? undefined : await tokenCaller(token);

    if (!caller) {
      c.header('WWW-Authenticate', challenge);

      throw new HTTPException(401, { message: 'Sign in to use Lab' });
    }

    await requireAccess(caller.user);

    c.set('caller', caller);

    await next();
  }
);
