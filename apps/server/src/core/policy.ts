import { schema } from '@lab/db';
import { eq, sql } from 'drizzle-orm';

import { isAdmin, standing } from '../account/auth';
import { env } from '../env';
import { limitResponses, publicFetch } from './addresses';
import { db } from './db';

type Reader = Pick<typeof db, 'select'>;

const DEFAULT_MONTHLY_LIMIT = 20;

const DEFAULT_STORAGE_LIMIT = 1000;

export function memberLimit(limit?: number | null) {
  return limit ?? env.LAB_MONTHLY_LIMIT ?? DEFAULT_MONTHLY_LIMIT;
}

export async function policy(ownerId: string, reader: Reader = db) {
  const [owner] = await reader
    .select({
      email: schema.user.email,
      emailVerified: schema.user.emailVerified,
      member: schema.workspaceMember,
    })
    .from(schema.user)
    .leftJoin(
      schema.workspaceMember,
      eq(schema.workspaceMember.email, sql`lower(${schema.user.email})`)
    )
    .where(eq(schema.user.id, ownerId));

  const active =
    owner !== undefined && standing(owner, owner.member) === 'active';

  const admin = active && isAdmin(owner);

  return {
    active,
    computer: admin || env.LAB_COMPUTER_USERS === 'everyone',
    fetch: limitResponses(admin ? fetch : publicFetch),
    privateNetwork: admin,
    spendLimit: admin ? undefined : memberLimit(owner?.member?.monthlyLimit),
    storageLimit: admin
      ? undefined
      : (env.LAB_STORAGE_LIMIT ?? DEFAULT_STORAGE_LIMIT),
  };
}
