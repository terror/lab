import { schema } from '@lab/db';
import { expect, test } from 'bun:test';

import { db } from './db';
import { policy } from './policy';

test('members have a storage limit by default', async () => {
  await db.insert(schema.user).values({
    createdAt: new Date(),
    email: 'policy@bar.test',
    emailVerified: true,
    id: 'policy',
    name: 'foo',
    updatedAt: new Date(),
  });

  expect((await policy('policy')).storageLimit).toBe(1000);
});
