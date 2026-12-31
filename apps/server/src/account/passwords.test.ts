import { schema } from '@lab/db';
import { beforeEach, expect, setSystemTime, spyOn, test } from 'bun:test';
import { DrizzleQueryError, eq } from 'drizzle-orm';

import { signIn, signInAdmin } from '../../test/auth';
import { call } from '../../test/client';
import app from '../app';
import { db } from '../core/db';
import { take } from '../core/rate';
import { env } from '../env';
import { passwordLink, setupLink } from './passwords';

const password = 'foo-bar-baz';

beforeEach(() => {
  Object.assign(env, { GOOGLE_CLIENT_ID: undefined });
});

async function post(path: string, body: unknown, address = '192.0.2.1') {
  const response = await app.request(`/api/auth${path}`, {
    body: JSON.stringify(body),
    headers: {
      'content-type': 'application/json',
      origin: env.LAB_ORIGIN,
      'x-real-ip': address,
    },
    method: 'POST',
  });

  const received: unknown = await response.json().catch(() => null);

  return {
    body: received,
    headers: new Headers({
      cookie: response.headers.get('set-cookie')?.split(';')[0] ?? '',
    }),
    status: response.status,
  };
}

function tokenOf(link: string) {
  const [page, token] = link.split('#');

  expect(page).toBe('http://localhost:3000/set-password');

  return token;
}

async function status(headers: Headers) {
  return (await call(headers, 'GET', '/models')).status;
}

const expired = {
  message:
    'This link expired or was already used. Ask the admin for a new one.',
};

test('an invited person chooses a password with their link and signs in', async () => {
  env.LAB_ALLOWED_EMAILS = [];

  const email = 'passwords@foo.com';

  const admin = await signInAdmin();

  const uninvited = await call(admin, 'POST', '/people/links', { email });

  await call(admin, 'POST', '/people/invites', { email });

  const { body } = await call(admin, 'POST', '/people/links', { email });

  const token = tokenOf(body.link);

  const read = await post('/password/link', { token });

  const short = await post('/password/set', {
    name: 'foo',
    password: 'foo',
    token,
  });

  const set = await post('/password/set', { name: 'foo', password, token });

  const again = await post('/password/set', { name: 'foo', password, token });

  const wrong = await post('/sign-in/email', { email, password: 'bar' });

  const signedIn = await post('/sign-in/email', { email, password });

  expect({
    again: again.body,
    read: read.body,
    sessions: [await status(set.headers), await status(signedIn.headers)],
    short: short.status,
    uninvited,
    wrong: wrong.status,
  }).toEqual({
    again: expired,
    read: { email, name: null },
    sessions: [200, 200],
    short: 400,
    uninvited: { body: { error: 'Person not found' }, status: 404 },
    wrong: 401,
  });
});

test('a sign-in that can’t be saved says so without logging who it was', async () => {
  const email = 'unsaved@foo.com';

  await signIn({ email, emailVerified: true });

  const token = tokenOf(await passwordLink(email));

  spyOn(db, 'transaction').mockRejectedValue(
    new DrizzleQueryError('foo', [email], new Error('bar'))
  );

  const logged = spyOn(console, 'error').mockImplementation(() => undefined);

  const { body, status: code } = await post('/password/set', {
    name: 'foo',
    password,
    token,
  });

  expect({
    body,
    code,
    reported: logged.mock.calls[0],
    revealed: Bun.inspect(logged.mock.calls).includes(email),
  }).toEqual({
    body: { message: 'Couldn’t finish that. Try again.' },
    code: 500,
    reported: [new Error('Failed query: foo', { cause: new Error('bar') })],
    revealed: false,
  });
});

test('a new link replaces the last one, and using it ends other sessions', async () => {
  const email = 'reset@foo.com';

  const headers = await signIn({ email, emailVerified: true });

  const first = tokenOf(await passwordLink(email));

  const second = tokenOf(await passwordLink(email));

  const old = await post('/password/link', { token: first });

  const set = await post('/password/set', {
    name: 'bar',
    password,
    token: second,
  });

  const last = tokenOf(await passwordLink(email));

  setSystemTime(Date.now() + 8 * 24 * 60 * 60_000);

  const late = await post('/password/link', { token: last });

  setSystemTime();

  expect({
    late: late.body,
    old: old.body,
    sessions: [await status(headers), await status(set.headers)],
  }).toEqual({ late: expired, old: expired, sessions: [401, 200] });
});

test('someone suspended can’t sign in, and guesses are limited', async () => {
  const email = 'suspended@foo.com';

  await post('/password/set', {
    name: 'foo',
    password,
    token: tokenOf(await passwordLink(email)),
  });

  await db
    .update(schema.workspaceMember)
    .set({ suspendedAt: new Date() })
    .where(eq(schema.workspaceMember.email, email));

  const refused = await post('/sign-in/email', { email, password });

  for (let guess = 0; guess < 9; guess += 1) {
    await post('/sign-in/email', { email, password: 'bar' });
  }

  const limited = await post('/sign-in/email', { email, password });

  expect({ limited: limited.status, refused: refused.body }).toEqual({
    limited: 429,
    refused: {
      message: 'Your access to Lab is suspended. Ask the admin to restore it.',
    },
  });
});

test('the admin gets a setup link until they have a password', async () => {
  const token = tokenOf((await setupLink()) ?? '');

  await post('/password/set', { name: 'foo', password, token });

  const after = await setupLink();

  const [admin] = await db
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(eq(schema.user.email, env.LAB_ADMIN_EMAIL));

  await db
    .delete(schema.account)
    .where(eq(schema.account.userId, admin?.id ?? ''));

  expect(after).toBeUndefined();
});

test('passwords are off when people sign in with Google', async () => {
  const link = await passwordLink('google@foo.com');

  const before = await call(new Headers(), 'GET', '/sign-in');

  env.GOOGLE_CLIENT_ID = 'foo';

  const after = await call(new Headers(), 'GET', '/sign-in');

  const token = tokenOf(link);

  const statuses = [
    await post('/password/link', { token }),
    await post('/password/set', { name: 'foo', password, token }),
    await post('/sign-in/email', { email: 'google@foo.com', password }),
    await post('/sign-up/email', {
      email: 'google@foo.com',
      name: 'foo',
      password,
    }),
  ].map((response) => response.status);

  expect({
    methods: [before.body, after.body],
    setup: await setupLink(),
    statuses,
  }).toEqual({
    methods: [{ passwords: true }, { passwords: false }],
    setup: undefined,
    statuses: [404, 404, 404, 404],
  });
});

test('guesses from one address don’t stop sign-ins from another', async () => {
  const email = 'guessed@foo.com';

  await post('/password/set', {
    name: 'foo',
    password,
    token: tokenOf(await passwordLink(email)),
  });

  for (let guess = 0; guess < 10; guess += 1) {
    await post('/sign-in/email', { email, password: 'bar' });
  }

  const from = async (address: string) =>
    (await post('/sign-in/email', { email, password }, address)).status;

  const before = await from('192.0.2.2');

  while (take('signIns', email) === undefined) {}

  const start = Date.now();

  setSystemTime(start + 59_000);

  const refused = [];

  for (let attempt = 0; attempt < 10; attempt += 1) {
    refused.push(await from('192.0.2.3'));
  }

  setSystemTime(start + 61_000);

  const after = await from('192.0.2.3');

  setSystemTime();

  expect([before, refused, after]).toEqual([
    200,
    Array.from({ length: 10 }, () => 429),
    200,
  ]);
});
