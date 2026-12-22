import { schema } from '@lab/db';
import { eq } from 'drizzle-orm';

import { allowed, isAdmin } from '../account/auth';
import { env } from '../env';
import { limitResponses, publicFetch } from './addresses';
import { db } from './db';

type Reader = Pick<typeof db, 'select'>;

export async function policy(ownerId: string, reader: Reader = db) {
  const [owner] = await reader
    .select({
      email: schema.user.email,
      emailVerified: schema.user.emailVerified,
    })
    .from(schema.user)
    .where(eq(schema.user.id, ownerId));

  const active = owner !== undefined && (await allowed(owner, reader));

  const admin = active && isAdmin(owner);

  return {
    active,
    computer: admin || env.LAB_COMPUTER_USERS === 'everyone',
    fetch: limitResponses(admin ? fetch : publicFetch),
    privateNetwork: admin,
    spendLimit: admin ? undefined : env.LAB_MONTHLY_LIMIT,
    storageLimit: admin ? undefined : env.LAB_STORAGE_LIMIT,
  };
}
