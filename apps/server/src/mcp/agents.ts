import { schema } from '@lab/db';
import { and, arrayContains, desc, eq, gt, isNull, max } from 'drizzle-orm';
import { createMiddleware } from 'hono/factory';
import { HTTPException } from 'hono/http-exception';

import { type User, requireAccess } from '../account/auth';
import { db } from '../core/db';
import { challenge, digest, resource } from './sign-in';

const {
  oauthAccessToken: access,
  oauthClient: client,
  oauthConsent: consent,
  oauthRefreshToken: refresh,
} = schema;

export async function listAgents(userId: string) {
  return db
    .select({
      connectedAt: consent.createdAt,
      id: consent.id,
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

export function disconnectAgent(userId: string, id: string) {
  return db.transaction(async (tx) => {
    const [removed] = await tx
      .delete(consent)
      .where(and(eq(consent.id, id), eq(consent.userId, userId)))
      .returning({ clientId: consent.clientId });

    if (!removed) {
      return false;
    }

    for (const table of [access, refresh]) {
      await tx
        .delete(table)
        .where(
          and(eq(table.clientId, removed.clientId), eq(table.userId, userId))
        );
    }

    return true;
  });
}

async function tokenOwner(token: string) {
  const [row] = await db
    .select({ user: schema.user })
    .from(access)
    .innerJoin(schema.user, eq(schema.user.id, access.userId))
    .where(
      and(
        eq(access.token, digest(token)),
        arrayContains(access.resources, [resource]),
        gt(access.expiresAt, new Date()),
        isNull(access.revoked)
      )
    );

  return row?.user;
}

export const requireAgent = createMiddleware<{ Variables: { user: User } }>(
  async (c, next) => {
    const [, token] =
      /^Bearer (\S+)$/i.exec(c.req.header('authorization') ?? '') ?? [];

    const user = token === undefined ? undefined : await tokenOwner(token);

    if (!user) {
      c.header('WWW-Authenticate', challenge);

      throw new HTTPException(401, { message: 'Sign in to use Lab' });
    }

    await requireAccess(user);

    c.set('user', user);

    await next();
  }
);
