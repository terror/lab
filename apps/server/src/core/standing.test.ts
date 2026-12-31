import { expect, test } from 'bun:test';

import { env } from '../env';
import { emailAllowed, seated } from './standing';

test('allowed emails match exactly, by domain, or with a wildcard', () => {
  expect([
    emailAllowed('foo@bar.com', []),
    emailAllowed('foo@bar.com', ['*']),
    emailAllowed('FOO@bar.com', ['foo@bar.com']),
    emailAllowed('foo@bar.com', ['*@bar.com']),
    emailAllowed('foo@bazbar.com', ['*@bar.com']),
    emailAllowed('foo@baz.bar.com', ['*@bar.com']),
    emailAllowed('bar@bar.com', ['foo@bar.com']),
  ]).toEqual([false, true, true, true, false, false, false]);
});

test('only the row decides outside the first workspace', () => {
  const row = {
    allowedByServer: false,
    removedAt: null,
    suspendedAt: null,
    workspaceId: 2,
  };

  const admin = { email: env.LAB_ADMIN_EMAIL, emailVerified: true };

  expect([
    seated(admin, undefined),
    seated(admin, row),
    seated(admin, { ...row, workspaceId: 1, suspendedAt: new Date() }),
    seated(admin, { ...row, suspendedAt: new Date() }),
    seated(admin, { ...row, removedAt: new Date() }),
    seated({ ...admin, emailVerified: false }, row),
  ]).toEqual([
    'uninvited',
    'active',
    'active',
    'suspended',
    'removed',
    'uninvited',
  ]);
});
