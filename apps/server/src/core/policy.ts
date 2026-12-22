import { schema } from '@lab/db';
import { eq, sql } from 'drizzle-orm';

import { allowed, isAdmin } from '../account/auth';
import { env } from '../env';
import { limitResponses, publicFetch } from './addresses';
import { db } from './db';

type Reader = Pick<typeof db, 'select'>;

const DEFAULT_MONTHLY_LIMIT = 20;

export function memberLimit(limit?: number | null) {
  return limit ?? env.LAB_MONTHLY_LIMIT ?? DEFAULT_MONTHLY_LIMIT;
}

export async function policy(ownerId: string, reader: Reader = db) {
  const [owner] = await reader
    .select({
      email: schema.user.email,
      emailVerified: schema.user.emailVerified,
      monthlyLimit: schema.workspaceMember.monthlyLimit,
    })
    .from(schema.user)
    .leftJoin(
      schema.workspaceMember,
      eq(schema.workspaceMember.email, sql`lower(${schema.user.email})`)
    )
    .where(eq(schema.user.id, ownerId));

  const active = owner !== undefined && (await allowed(owner, reader));

  const admin = active && isAdmin(owner);

  return {
    active,
    cards: admin,
    computer: admin || env.LAB_COMPUTER_USERS === 'everyone',
    fetch: limitResponses(admin ? fetch : publicFetch),
    privateNetwork: admin,
    spendLimit: admin ? undefined : memberLimit(owner?.monthlyLimit),
    storageLimit: admin ? undefined : env.LAB_STORAGE_LIMIT,
  };
}
