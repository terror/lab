import { schema } from '@lab/db';
import { and, eq, isNull, lt, or } from 'drizzle-orm';
import { createMiddleware } from 'hono/factory';
import { HTTPException } from 'hono/http-exception';
import { createHash, randomBytes } from 'node:crypto';

import { type User, requireAccess } from '../account/auth';
import { db } from '../core/db';

const MINUTE = 60_000;

const table = schema.agentKey;

function digest(key: string) {
  return createHash('sha256').update(key).digest('hex');
}

export async function createKey(ownerId: string) {
  const key = `lab_${randomBytes(32).toString('base64url')}`;

  const row = { createdAt: new Date(), hash: digest(key), usedAt: null };

  await db
    .insert(table)
    .values({ ...row, ownerId })
    .onConflictDoUpdate({ set: row, target: table.ownerId });

  return key;
}

export async function deleteKey(ownerId: string) {
  await db.delete(table).where(eq(table.ownerId, ownerId));
}

export async function savedKey(ownerId: string) {
  const [row] = await db
    .select({ createdAt: table.createdAt, usedAt: table.usedAt })
    .from(table)
    .where(eq(table.ownerId, ownerId));

  return row ?? null;
}

async function keyOwner(key: string) {
  const [row] = await db
    .select({ user: schema.user })
    .from(table)
    .innerJoin(schema.user, eq(schema.user.id, table.ownerId))
    .where(eq(table.hash, digest(key)));

  return row?.user;
}

async function markUsed(ownerId: string) {
  const now = new Date();

  await db
    .update(table)
    .set({ usedAt: now })
    .where(
      and(
        eq(table.ownerId, ownerId),
        or(
          isNull(table.usedAt),
          lt(table.usedAt, new Date(now.getTime() - MINUTE))
        )
      )
    );
}

export const requireKey = createMiddleware<{ Variables: { user: User } }>(
  async (c, next) => {
    const [, key] =
      /^Bearer (\S+)$/i.exec(c.req.header('authorization') ?? '') ?? [];

    const user = key === undefined ? undefined : await keyOwner(key);

    if (!user) {
      throw new HTTPException(401, {
        message:
          'This key doesn’t work. Create a new one in Settings → Profile.',
      });
    }

    await requireAccess(user);
    await markUsed(user.id);

    c.set('user', user);

    await next();
  }
);
