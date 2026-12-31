import { schema } from '@lab/db';
import { userDocs } from '@lab/harness';
import { symmetricDecrypt } from 'better-auth/crypto';
import { expect, mock, spyOn, test } from 'bun:test';
import { eq, ne } from 'drizzle-orm';

import { signIn } from '../../test/auth';
import { call, create, raw } from '../../test/client';
import app from '../app';
import { db } from '../core/db';
import * as docs from '../core/user-docs';
import { readUserDoc } from '../core/user-docs';
import { env } from '../env';
import { access } from './access';
import { auth, sealOAuthTokens } from './auth';

test('accounts without a verified email are not allowed', async () => {
  expect(
    await call(await signIn({ emailVerified: false }), 'GET', '/conversations')
  ).toEqual({
    body: {
      error: 'This account isn’t invited to Lab. Ask the admin for an invite.',
    },
    status: 403,
  });
});

test('the admin email still needs to be verified', async () => {
  expect([
    await access({ email: env.LAB_ADMIN_EMAIL, emailVerified: true }),
    await access({ email: env.LAB_ADMIN_EMAIL, emailVerified: false }),
  ]).toEqual(['active', 'uninvited']);
});

test('account changes that Lab never makes are turned off', async () => {
  const headers = await signIn();

  const statuses = [];

  for (const path of [
    '/get-access-token',
    '/link-social',
    '/refresh-token',
    '/revoke-other-sessions',
    '/revoke-sessions',
    '/unlink-account',
    '/update-user',
  ]) {
    statuses.push((await raw(headers, `/auth${path}`, 'POST', {})).status);
  }

  expect(statuses).toEqual(Array.from({ length: 7 }, () => 404));
});

test('signing out clears stored files from the browser', async () => {
  const headers = await signIn();

  const response = await raw(headers, '/auth/sign-out', 'POST', {});

  expect({
    clearSiteData: response.headers.get('clear-site-data'),
    status: response.status,
  }).toEqual({
    clearSiteData: '"cache"',
    status: 200,
  });
});

test('changes from other sites are rejected', async () => {
  const headers = await signIn();

  const id = await create(headers);

  async function sent(from: Record<string, string>) {
    const response = await app.request(`/api/conversations/${id}/read`, {
      headers: { ...Object.fromEntries(headers), ...from },
      method: 'POST',
    });

    return [response.status, await response.text()];
  }

  const rejected = [403, '{"error":"This request came from another site"}'];

  expect({
    app: await sent({
      origin: env.LAB_ORIGIN,
      'sec-fetch-site': 'same-origin',
    }),
    crossSite: await sent({
      origin: 'https://foo.example',
      'sec-fetch-site': 'cross-site',
    }),
    native: await sent({}),
    opaque: await sent({ origin: 'null' }),
    sameSite: await sent({ 'sec-fetch-site': 'same-site' }),
  }).toEqual({
    app: [204, ''],
    crossSite: rejected,
    native: [204, ''],
    opaque: rejected,
    sameSite: rejected,
  });
});

test('google tokens are stored encrypted, including ones saved before', async () => {
  const headers = await signIn();

  const session = await auth.api.getSession({ headers });

  const table = schema.account;

  await db.insert(table).values({
    accessToken: 'foo',
    accessTokenExpiresAt: new Date(Date.now() + 3_600_000),
    accountId: 'bar',
    createdAt: new Date(),
    id: 'baz',
    providerId: 'google',
    refreshToken: 'qux',
    updatedAt: new Date(),
    userId: session?.user.id ?? '',
  });

  const stored = async () => {
    const [row] = await db
      .select({
        accessToken: table.accessToken,
        refreshToken: table.refreshToken,
      })
      .from(table)
      .where(eq(table.id, 'baz'));

    return row;
  };

  await sealOAuthTokens();

  const sealed = await stored();

  await sealOAuthTokens();

  const { accessToken } = await auth.api.getAccessToken({
    body: { accountId: 'baz' },
    headers,
  });

  const envelope = expect.stringMatching(/^(?:[0-9a-f]{2})+$/);

  expect({
    accessToken,
    again: await stored(),
    refreshToken: await symmetricDecrypt({
      data: sealed?.refreshToken ?? '',
      key: (await auth.$context).secretConfig,
    }),
    sealed,
  }).toEqual({
    accessToken: 'foo',
    again: sealed,
    refreshToken: 'qux',
    sealed: { accessToken: envelope, refreshToken: envelope },
  });
});

async function attempt(address: string) {
  const { status } = await app.request('/api/auth/sign-in/social', {
    body: JSON.stringify({ provider: 'google' }),
    headers: { 'content-type': 'application/json', 'x-real-ip': address },
    method: 'POST',
  });

  return status;
}

test('one person signing in too often does not hold up anyone else', async () => {
  const { rateLimit } = await auth.$context;

  rateLimit.enabled = true;

  try {
    const statuses = [];

    for (const address of [
      '192.0.2.1',
      '192.0.2.1',
      '192.0.2.1',
      '192.0.2.1',
      '192.0.2.2',
    ]) {
      statuses.push(await attempt(address));
    }

    expect(statuses).toEqual([200, 200, 200, 429, 200]);
  } finally {
    rateLimit.enabled = false;
  }
});

test('people who just joined wait for their welcome, but the admin doesn’t', async () => {
  env.LAB_ADMIN_EMAIL = 'admin@welcome.com';

  const { internalAdapter } = await auth.$context;

  const welcome = async (email: string) => {
    const { user } = await internalAdapter.createOAuthUser(
      { email, emailVerified: true, name: 'foo' },
      { accountId: email, providerId: 'google' }
    );

    return (await readUserDoc(userDocs.preferences, user.id))?.welcome;
  };

  expect([
    await welcome('foo@welcome.com'),
    await welcome('Admin@welcome.com'),
  ]).toEqual(['waiting', undefined]);
});

test('someone whose welcome can’t be saved still joins', async () => {
  spyOn(docs, 'changeUserDoc').mockRejectedValue(new Error('foo'));

  const logged = spyOn(console, 'error').mockImplementation(() => undefined);

  const { internalAdapter } = await auth.$context;

  const join = async (accountId: string) => {
    const { user } = await internalAdapter.createOAuthUser(
      { email: `${accountId}@welcome.com`, emailVerified: true, name: 'foo' },
      { accountId, providerId: 'google' }
    );

    return user.name;
  };

  const failed = await join('bar');

  spyOn(docs, 'changeUserDoc').mockReturnValue(new Promise(() => undefined));
  spyOn(Bun, 'sleep').mockResolvedValue(undefined);

  expect({
    failed,
    logged: logged.mock.calls,
    stuck: await join('baz'),
  }).toEqual({ failed: 'foo', logged: [[new Error('foo')]], stuck: 'foo' });
});

test('only an admin whose account is the first one sets up Lab', async () => {
  env.LAB_ADMIN_EMAIL = 'first@welcome.com';

  const { internalAdapter } = await auth.$context;

  const where = mock(() => ({ limit: async () => [] }));

  spyOn(db, 'select').mockReturnValueOnce({
    from: () => ({ where }),
  } as unknown as ReturnType<typeof db.select>);

  const { user } = await internalAdapter.createOAuthUser(
    { email: env.LAB_ADMIN_EMAIL, emailVerified: true, name: 'foo' },
    { accountId: 'setup', providerId: 'google' }
  );

  expect(where).toHaveBeenCalledWith(ne(schema.user.id, user.id));

  expect((await readUserDoc(userDocs.preferences, user.id))?.welcome).toBe(
    'setup'
  );
});
