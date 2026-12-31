import { schema } from '@lab/db';
import { expect, test } from 'bun:test';

import { env } from '../env';
import { db } from './db';
import { policy } from './policy';

async function limits() {
  const { privateNetwork, spendLimit, storageLimit } = await policy('policy');

  return { privateNetwork, spendLimit, storageLimit };
}

test('only the admin has no limits', async () => {
  await db.insert(schema.user).values({
    createdAt: new Date(),
    email: 'policy@bar.test',
    emailVerified: true,
    id: 'policy',
    name: 'foo',
    updatedAt: new Date(),
  });

  await db
    .insert(schema.workspaceMember)
    .values({ email: 'policy@bar.test', userId: 'policy' });

  const member = await limits();

  env.LAB_ADMIN_EMAIL = 'policy@bar.test';

  expect({ admin: await limits(), member }).toEqual({
    admin: {
      privateNetwork: true,
      spendLimit: undefined,
      storageLimit: undefined,
    },
    member: { privateNetwork: false, spendLimit: 20, storageLimit: 1000 },
  });
});
