import { schema } from '@lab/db';
import { eq } from 'drizzle-orm';
import { createMiddleware } from 'hono/factory';
import { HTTPException } from 'hono/http-exception';
import { randomBytes } from 'node:crypto';

import { bearerToken, digest } from '../account/agent-sign-in';
import { type User, requireAccess } from '../account/auth';
import { db } from '../core/db';
import { found } from '../http/found';

const table = schema.sendKey;

const KEY_BYTES = 32;

const shown = { createdAt: table.createdAt, usedAt: table.usedAt };

export async function readKey(ownerId: string) {
  const [key] = await db
    .select(shown)
    .from(table)
    .where(eq(table.ownerId, ownerId));

  return key ?? null;
}

export async function createKey(ownerId: string) {
  const secret = `lab_${randomBytes(KEY_BYTES).toString('base64url')}`;

  const fresh = { createdAt: new Date(), hash: digest(secret), usedAt: null };

  const [key] = await db
    .insert(table)
    .values({ ...fresh, ownerId })
    .onConflictDoUpdate({ set: fresh, target: table.ownerId })
    .returning(shown);

  return { key: found(key, 'Key not found'), secret };
}

export async function removeKey(ownerId: string) {
  await db.delete(table).where(eq(table.ownerId, ownerId));
}

async function keyOwner(hash: string) {
  const [row] = await db
    .select({ user: schema.user })
    .from(table)
    .innerJoin(schema.user, eq(schema.user.id, table.ownerId))
    .where(eq(table.hash, hash));

  return row?.user;
}

export const requireKey = createMiddleware<{ Variables: { user: User } }>(
  async (c, next) => {
    const secret = bearerToken(c.req.raw.headers);

    const hash = secret && digest(secret);

    const user = hash ? await keyOwner(hash) : undefined;

    if (!hash || !user) {
      throw new HTTPException(401, {
        message: 'This key doesn’t work. Create a new one in Lab’s settings.',
      });
    }

    await requireAccess(user);

    await db
      .update(table)
      .set({ usedAt: new Date() })
      .where(eq(table.hash, hash));

    c.set('user', user);

    await next();
  }
);
