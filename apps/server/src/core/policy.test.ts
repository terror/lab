import { schema } from '@lab/db';
import { expect, test } from 'bun:test';

import { env } from '../env';
import { db } from './db';
import { allowance, policy } from './policy';
import { roleIn } from './standing';
import { FIRST_WORKSPACE } from './workspaces';

async function limits(role: 'admin' | 'member') {
  await db
    .insert(schema.workspaceMember)
    .values({
      email: 'policy@bar.test',
      role,
      userId: 'policy',
      workspaceId: FIRST_WORKSPACE,
    })
    .onConflictDoUpdate({
      set: { role },
      target: [
        schema.workspaceMember.workspaceId,
        schema.workspaceMember.email,
      ],
    });

  const { privateNetwork, storageLimit } = await policy('policy');

  const { limit } = await allowance({
    userId: 'policy',
    workspaceId: FIRST_WORKSPACE,
  });

  return { limit, privateNetwork, storageLimit };
}

test('only the admin has no limits, whatever role is stored', async () => {
  await db.insert(schema.user).values({
    createdAt: new Date(),
    email: 'policy@bar.test',
    emailVerified: true,
    id: 'policy',
    name: 'foo',
    updatedAt: new Date(),
  });

  const former = await limits('admin');

  env.LAB_ADMIN_EMAIL = 'policy@bar.test';

  expect({ admin: await limits('member'), former }).toEqual({
    admin: {
      limit: undefined,
      privateNetwork: true,
      storageLimit: undefined,
    },
    former: { limit: 20, privateNetwork: false, storageLimit: 1000 },
  });
});

test('the stored role decides in other workspaces', () => {
  const workspaceId = FIRST_WORKSPACE + 1;

  expect([
    roleIn({ email: 'foo@bar.test' }, { role: 'admin', workspaceId }),
    roleIn({ email: env.LAB_ADMIN_EMAIL }, { role: 'member', workspaceId }),
  ]).toEqual(['admin', 'member']);
});
