import { schema } from '@lab/db';
import { and, eq } from 'drizzle-orm';

import { env } from '../env';
import { limitResponses, publicFetch } from './addresses';
import { type Reader, db } from './db';
import { isAdmin, roleIn, seated } from './standing';
import { LEGACY_PATH_WORKSPACE } from './workspaces';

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
      and(
        eq(schema.workspaceMember.workspaceId, LEGACY_PATH_WORKSPACE),
        eq(schema.workspaceMember.userId, schema.user.id)
      )
    )
    .where(eq(schema.user.id, ownerId));

  const active =
    owner !== undefined && seated(owner, owner.member) === 'active';

  const admin = active && isAdmin(owner);

  return {
    active,
    computer: admin || env.LAB_COMPUTER_USERS === 'everyone',
    fetch: limitResponses(admin ? fetch : publicFetch),
    privateNetwork: admin,
    spendLimit:
      owner?.member && roleIn(owner, owner.member) === 'admin'
        ? undefined
        : memberLimit(owner?.member?.monthlyLimit),
    storageLimit: admin
      ? undefined
      : (env.LAB_STORAGE_LIMIT ?? DEFAULT_STORAGE_LIMIT),
  };
}
