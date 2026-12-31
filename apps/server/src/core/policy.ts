import { schema } from '@lab/db';
import { and, eq } from 'drizzle-orm';

import { env } from '../env';
import { limitResponses, publicFetch } from './addresses';
import { type Reader, db } from './db';
import { type Payer, isAdmin, roleIn, seated } from './standing';
import { LEGACY_PATH_WORKSPACE } from './workspaces';

const DEFAULT_MONTHLY_LIMIT = 20;

const DEFAULT_STORAGE_LIMIT = 1000;

export function memberLimit(limit?: number | null) {
  return limit ?? env.LAB_MONTHLY_LIMIT ?? DEFAULT_MONTHLY_LIMIT;
}

async function member({ userId, workspaceId }: Payer, reader: Reader) {
  const [person] = await reader
    .select({
      email: schema.user.email,
      emailVerified: schema.user.emailVerified,
      member: schema.workspaceMember,
    })
    .from(schema.user)
    .leftJoin(
      schema.workspaceMember,
      and(
        eq(schema.workspaceMember.workspaceId, workspaceId),
        eq(schema.workspaceMember.userId, schema.user.id)
      )
    )
    .where(eq(schema.user.id, userId));

  return {
    active: person !== undefined && seated(person, person.member) === 'active',
    person,
  };
}

export async function allowance(payer: Payer) {
  const { active, person } = await member(payer, db);

  const unlimited = person?.member && roleIn(person, person.member) === 'admin';

  return {
    active,
    limit: unlimited ? undefined : memberLimit(person?.member?.monthlyLimit),
  };
}

export async function policy(userId: string, reader: Reader = db) {
  const { active, person } = await member(
    { userId, workspaceId: LEGACY_PATH_WORKSPACE },
    reader
  );

  const admin = active && person !== undefined && isAdmin(person);

  return {
    active,
    computer: admin || env.LAB_COMPUTER_USERS === 'everyone',
    fetch: limitResponses(admin ? fetch : publicFetch),
    privateNetwork: admin,
    storageLimit: admin
      ? undefined
      : (env.LAB_STORAGE_LIMIT ?? DEFAULT_STORAGE_LIMIT),
  };
}
