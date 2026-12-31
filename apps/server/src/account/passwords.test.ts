import { schema } from '@lab/db';
import { beforeEach, expect, setSystemTime, spyOn, test } from 'bun:test';
import { DrizzleQueryError, eq, ilike } from 'drizzle-orm';

import { approve, connect, newAgent } from '../../test/agent';
import { signIn, signInAdmin } from '../../test/auth';
import { call, create } from '../../test/client';
import app from '../app';
import { db } from '../core/db';
import { take } from '../core/rate';
import { env } from '../env';
import * as standing from './access';
import * as links from './passwords';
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

async function reaches({ open }: Awaited<ReturnType<typeof connect>>) {
  return open().connected.then(
    () => true,
    () => false
  );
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

test('an invited person is welcomed by who invited them until they finish', async () => {
  env.LAB_ALLOWED_EMAILS = [];

  const email = 'welcome@foo.com';

  const admin = await signInAdmin();

  await call(admin, 'POST', '/people/invites', { email });

  const { headers } = await post('/password/set', {
    name: 'foo',
    password,
    token: tokenOf(await passwordLink(email)),
  });

  const welcome = async (method = 'GET', change?: object) =>
    (await call(headers, method, '/preferences', change)).body.preferences
      .welcome;

  const inviter = async () =>
    (await call(headers, 'GET', '/profile/inviter')).body;

  const { user } = (await call(admin, 'GET', '/auth/get-session')).body;

  const [waiting, invited] = [await welcome(), await inviter()];

  spyOn(standing, 'access').mockImplementation(async (person) =>
    person.email === email ? 'active' : 'suspended'
  );

  expect({
    gone: await inviter(),
    invited,
    seen: [await welcome('PATCH', { welcome: 'seen' }), await welcome()],
    waiting,
  }).toEqual({
    gone: { inviter: null },
    invited: { inviter: { image: user.image, name: user.name } },
    seen: ['seen', 'seen'],
    waiting: 'waiting',
  });
});

test('a sign-in that can’t be saved says so without logging who it was', async () => {
  const email = 'unsaved@foo.com';

  await signIn({ email, emailVerified: true });

  const token = tokenOf(await passwordLink(email));

  spyOn(db, 'transaction')
    .mockResolvedValueOnce(true)
    .mockRejectedValue(new DrizzleQueryError('foo', [email], new Error('bar')));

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

test('a new password disconnects only that person’s agents, connected or connecting', async () => {
  const email = 'agents@foo.com';

  const headers = await signIn({ email, emailVerified: true });

  const connected = await connect(headers, 'foo');

  const other = await connect(await signIn(), 'bar');

  const connecting = newAgent('baz');

  const opened = connecting.open();

  await opened.connected.catch(() => undefined);

  const answered = await approve(
    headers,
    connecting.saved.url ?? new URL('http://foo')
  );

  await post('/password/set', {
    name: 'foo',
    password,
    token: tokenOf(await passwordLink(email)),
  });

  const { headers: again } = await post('/sign-in/email', { email, password });

  const refused = await opened.transport
    .finishAuth(answered.searchParams.get('code') ?? '')
    .catch((error: unknown) => String(error));

  const [user] = await accounts(email);

  const held = [
    schema.oauthAccessToken,
    schema.oauthConsent,
    schema.oauthRefreshToken,
  ].map((table) => db.$count(table, eq(table.userId, user?.id ?? '')));

  expect({
    agents: (await call(again, 'GET', '/mcp/agents')).body,
    connected: await reaches(connected),
    held: await Promise.all(held),
    other: await reaches(other),
    refused,
  }).toEqual({
    agents: { agents: [] },
    connected: false,
    held: [0, 0, 0],
    other: true,
    refused: 'InvalidRequestError: session no longer exists',
  });
});

test('a link still works after agents couldn’t be disconnected', async () => {
  const email = 'retried@foo.com';

  const agent = await connect(await signIn({ email, emailVerified: true }));

  const token = tokenOf(await passwordLink(email));

  const set = () => post('/password/set', { name: 'foo', password, token });

  spyOn(console, 'error').mockImplementation(() => undefined);
  spyOn(db, 'transaction').mockRejectedValueOnce(new Error('bar'));

  const failed = await set();

  const { status: retried } = await set();

  const { body: used } = await set();

  expect({
    agent: await reaches(agent),
    failed: { body: failed.body, status: failed.status },
    retried,
    used,
  }).toEqual({
    agent: false,
    failed: {
      body: { message: 'Couldn’t finish that. Try again.' },
      status: 500,
    },
    retried: 200,
    used: expired,
  });
});

async function spell(email: string, stored: string) {
  const headers = await signIn({ email, emailVerified: true });

  await db
    .update(schema.user)
    .set({ email: stored })
    .where(eq(schema.user.email, email));

  return headers;
}

function accounts(email: string) {
  return db
    .select({ email: schema.user.email, id: schema.user.id })
    .from(schema.user)
    .where(ilike(schema.user.email, email))
    .orderBy(schema.user.email);
}

test('a link opens the account stored with capitals instead of adding one', async () => {
  const email = 'capital@foo.com';

  const chat = await create(await spell(email, 'Capital@foo.com'));

  const [before] = await accounts(email);

  const token = tokenOf(await passwordLink(email));

  await post('/password/set', { name: 'foo', password, token });

  const { headers } = await post('/sign-in/email', { email, password });

  expect({
    accounts: await accounts(email),
    chat: (await call(headers, 'GET', `/conversations/${chat}`)).status,
  }).toEqual({ accounts: [{ email, id: before?.id ?? '' }], chat: 200 });
});

test('a link opens neither of two accounts that differ only in capitals', async () => {
  const email = 'twin@foo.com';

  await spell(email, 'Twin@foo.com');
  await spell(email, 'TWIN@foo.com');

  const before = await accounts(email);

  const token = tokenOf(await passwordLink(email));

  const refused = {
    message:
      'More than one account uses this address with different capitals, so Lab can’t tell which is yours. Ask the admin for help.',
  };

  const set = await post('/password/set', { name: 'foo', password, token });
  const read = await post('/password/link', { token });

  const after = await accounts(email);

  await signIn({ email, emailVerified: true });

  const exact = await post('/password/set', {
    name: 'foo',
    password,
    token: tokenOf(await passwordLink(email)),
  });

  expect({
    after,
    exact: exact.status,
    read: read.body,
    set: set.body,
  }).toEqual({ after: before, exact: 200, read: refused, set: refused });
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

test('a link changes nothing while its person has no access', async () => {
  env.LAB_ALLOWED_EMAILS = [];

  const email = 'refused@foo.com';

  const admin = await signInAdmin();

  const set = (link: string, chosen = password) =>
    post('/password/set', {
      name: 'foo',
      password: chosen,
      token: tokenOf(link),
    });

  await call(admin, 'POST', '/people/invites', { email });

  await set(await passwordLink(email));

  const link = await passwordLink(email);

  const suspendedAt = async (value: Date | null) => {
    await db
      .update(schema.workspaceMember)
      .set({ suspendedAt: value })
      .where(eq(schema.workspaceMember.email, email));
  };

  await suspendedAt(new Date());

  const suspended = await set(link, 'bar-baz-qux');

  await suspendedAt(null);

  const kept = await post('/sign-in/email', { email, password });

  expect({
    kept: kept.status,
    restored: (await set(link)).status,
    suspended: suspended.body,
  }).toEqual({
    kept: 200,
    restored: 200,
    suspended: {
      code: 'suspended',
      message: 'Your access to Lab is suspended. Ask the admin to restore it.',
    },
  });
});

test('a link is gone once its person loses access, even if they return', async () => {
  env.LAB_ALLOWED_EMAILS = [];

  const email = 'returned@foo.com';

  const admin = await signInAdmin();

  const people = async () => (await call(admin, 'GET', '/people')).body;

  const invite = () => call(admin, 'POST', '/people/invites', { email });

  const open = async (link: string) =>
    (await post('/password/link', { token: tokenOf(link) })).body;

  await invite();

  const invited = await passwordLink(email);

  await call(
    admin,
    'DELETE',
    `/people/invites/${(await people()).invites[0].id}`
  );

  await invite();

  const cancelled = await open(invited);

  await post('/password/set', {
    name: 'foo',
    password,
    token: tokenOf(await passwordLink(email)),
  });

  const person = (await people()).people.find(
    (candidate: { email: string }) => candidate.email === email
  );

  const lost = async (change: 'removed' | 'suspended') => {
    const link = await passwordLink(email);

    await call(admin, 'PATCH', `/people/${person.id}`, { [change]: true });
    await call(admin, 'PATCH', `/people/${person.id}`, { [change]: false });

    return open(link);
  };

  const [suspended, removed] = [await lost('suspended'), await lost('removed')];

  const last = await passwordLink(email);

  const signedIn = await post('/sign-in/email', { email, password });

  await call(signedIn.headers, 'DELETE', '/profile');

  await invite();

  expect({
    cancelled,
    deleted: await open(last),
    removed,
    suspended,
  }).toEqual({
    cancelled: expired,
    deleted: expired,
    removed: expired,
    suspended: expired,
  });
});

test('losing access and using or making a link at once end as if one came first', async () => {
  env.LAB_ALLOWED_EMAILS = [];

  const admin = await signInAdmin();

  const people = async () => (await call(admin, 'GET', '/people')).body;

  const email = 'racing@foo.com';

  await call(admin, 'POST', '/people/invites', { email });

  const { invites } = await people();

  const invited = invites.find(
    (candidate: { email: string }) => candidate.email === email
  );

  const cancel = () => call(admin, 'DELETE', `/people/invites/${invited.id}`);

  const { access } = standing;

  const cancelled = new Array<ReturnType<typeof cancel>>();

  const checking = spyOn(standing, 'access').mockImplementation(
    async (identity) => {
      const state = await access(identity);

      if (identity.email === email && checking.mock.calls.length > 1) {
        checking.mockRestore();

        cancelled.push(cancel());

        await Bun.sleep(100);
      }

      return state;
    }
  );

  const { status: chosen } = await post('/password/set', {
    name: 'foo',
    password,
    token: tokenOf(await passwordLink(email)),
  });

  const { status: kept } = (await cancelled[0]) ?? {};

  const person = (await people()).people.find(
    (candidate: { email: string }) => candidate.email === email
  );

  const suspend = (suspended: boolean) =>
    call(admin, 'PATCH', `/people/${person?.id}`, { suspended });

  const save = passwordLink;

  const suspending = new Array<ReturnType<typeof suspend>>();

  spyOn(links, 'passwordLink').mockImplementationOnce(async (address) => {
    suspending.push(suspend(true));

    await Bun.sleep(100);

    return save(address);
  });

  const { body } = await call(admin, 'POST', '/people/links', { email });

  await Promise.all(suspending);

  await suspend(false);

  const { body: opened } = await post('/password/link', {
    token: tokenOf(body.link),
  });

  expect({ chosen, kept, opened }).toEqual({
    chosen: 200,
    kept: 404,
    opened: expired,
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

  const start = Date.now();

  setSystemTime(start);

  for (let guess = 0; guess < 10; guess += 1) {
    await post('/sign-in/email', { email, password: 'bar' });
  }

  const from = async (address: string) =>
    (await post('/sign-in/email', { email, password }, address)).status;

  const before = await from('192.0.2.2');

  while (take('signIns', email) === undefined) {}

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
