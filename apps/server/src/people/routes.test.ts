import { schema } from '@lab/db';
import { beforeEach, expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { signIn, signInAdmin } from '../../test/auth';
import { call, saying } from '../../test/client';
import { access } from '../account/access';
import { db } from '../core/db';
import { env } from '../env';

beforeEach(() => {
  env.LAB_ALLOWED_EMAILS = [];
});

test('an invited address can join, and canceling the invite closes the door', async () => {
  const admin = await signInAdmin();

  const person = { email: 'foo@bar.com', emailVerified: true };

  const before = await access(person);

  const invited = await call(admin, 'POST', '/people/invites', {
    email: ' FOO@bar.com ',
  });

  const [pending] = invited.body.invites;

  const during = [
    await access(person),
    await access({ ...person, emailVerified: false }),
  ];

  const again = await call(admin, 'POST', '/people/invites', {
    email: 'foo@bar.com',
  });

  const canceled = await call(admin, 'DELETE', `/people/invites/${pending.id}`);

  expect({
    after: await access(person),
    again,
    before,
    canceled: canceled.body.invites,
    during,
    invited: [invited.status, pending.email],
  }).toEqual({
    after: 'uninvited',
    again: { body: { error: 'They’re already invited' }, status: 409 },
    before: 'uninvited',
    canceled: [],
    during: ['active', 'uninvited'],
    invited: [201, 'foo@bar.com'],
  });
});

test('someone who joined is listed as a person, not an invite', async () => {
  const admin = await signInAdmin();

  const { body } = await call(admin, 'POST', '/people/invites', {
    email: 'baz@bar.com',
  });

  const [{ id }] = body.invites;

  const headers = await signIn({ email: 'baz@bar.com', emailVerified: true });

  const { body: listed } = await call(admin, 'GET', '/people');

  const canceled = await call(admin, 'DELETE', `/people/invites/${id}`);

  const again = await call(admin, 'POST', '/people/invites', {
    email: 'baz@bar.com',
  });

  const chats = await call(headers, 'GET', '/conversations');

  await db
    .delete(schema.workspaceMember)
    .where(eq(schema.workspaceMember.id, id));

  expect({
    again,
    canceled,
    chats: chats.status,
    invites: listed.invites,
    people: listed.people.map(
      ({ admin: first, email }: { admin: boolean; email: string }) => [
        email,
        first,
      ]
    ),
  }).toEqual({
    again: { body: { error: 'They already use Lab' }, status: 409 },
    canceled: { body: { error: 'Invite not found' }, status: 404 },
    chats: 200,
    invites: [],
    people: [
      [env.LAB_ADMIN_EMAIL, true],
      ['baz@bar.com', false],
    ],
  });
});

test('an invite lets in the account with that address, whatever its capitals', async () => {
  const admin = await signInAdmin();

  const matches = async (
    email: string,
    stored: string[],
    expected: number[],
    unverified?: string
  ) => {
    const people = new Array<Headers>();

    for (const address of stored) {
      const placeholder = `${crypto.randomUUID()}@bar.com`;

      const emailVerified = address !== unverified;

      people.push(await signIn({ email: placeholder, emailVerified }));

      await db
        .update(schema.user)
        .set({ email: address })
        .where(eq(schema.user.email, placeholder));
    }

    const statuses = () =>
      Promise.all(
        people.map(
          async (headers) =>
            (await call(headers, 'GET', '/conversations')).status
        )
      );

    const before = await statuses();

    await call(admin, 'POST', '/people/invites', { email });

    expect([before, await statuses()]).toEqual([
      stored.map(() => 403),
      expected,
    ]);
  };

  await matches('qux@bar.com', ['qux@bar.com'], [200]);
  await matches('hank@bar.com', ['Hank@bar.com'], [200]);
  await matches('kate@bar.com', ['\u212Aate@bar.com'], [403]);
  await matches('info@bar.com', ['İnfo@bar.com'], [403]);
  await matches('sam@bar.com', ['Sam@bar.com', 'sam@bar.com'], [200, 200]);

  await matches(
    'pat@bar.com',
    ['Pat@bar.com', 'pat@bar.com'],
    [200, 403],
    'pat@bar.com'
  );
});

test('only the admin manages Lab', async () => {
  env.LAB_ALLOWED_EMAILS = ['*'];

  const headers = await signIn();

  const replies = await Promise.all([
    call(headers, 'GET', '/people'),
    call(headers, 'GET', '/workspace/models'),
    call(headers, 'GET', '/providers'),
    call(headers, 'PATCH', '/people/foo', { suspended: true }),
    call(headers, 'DELETE', '/people/foo'),
    call(headers, 'POST', '/people/links', { email: 'foo@bar.com' }),
  ]);

  expect(replies.map(({ status }) => status)).toEqual([
    403, 403, 403, 403, 403, 403,
  ]);
});

test('inviting someone back skips the scheduled runs they missed', async () => {
  const admin = await signInAdmin();

  const email = 'corge@bar.com';

  await signIn({ email, emailVerified: true });

  const [user] = await db
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(eq(schema.user.email, email));

  const ownerId = user?.id ?? '';

  await db.insert(schema.scheduledTask).values({
    cron: '0 9 * * *',
    description: 'foo',
    nextRunAt: new Date('2026-01-01T09:00:00Z'),
    ownerId,
    prompt: 'bar',
    timezone: 'UTC',
    title: 'baz',
  });

  const { status } = await call(admin, 'POST', '/people/invites', {
    email,
  });

  const [task] = await db
    .select({ nextRunAt: schema.scheduledTask.nextRunAt })
    .from(schema.scheduledTask)
    .where(eq(schema.scheduledTask.ownerId, ownerId));

  expect([status, Number(task?.nextRunAt) > Date.now()]).toEqual([201, true]);
});

test('commands find people by email', async () => {
  const admin = await signInAdmin();

  const headers = await signIn();

  const {
    body: {
      user: { email },
    },
  } = await call(headers, 'GET', '/auth/get-session');

  const say = saying(admin);

  const invited = `qux-${email}`;

  for (const address of [email, invited]) {
    await call(admin, 'POST', '/people/invites', { email: address });
  }

  const path = `/people/${encodeURIComponent(email.toUpperCase())}`;

  const row = async (address: string) => {
    const text = await say('person_list', 'GET', '/people');

    return text
      .split('\n')
      .find((line) => line.startsWith(`${address} `))
      ?.split(/ {2,}/)
      .slice(1);
  };

  const shown = email.toUpperCase();

  const removed = { removed: true };

  expect([
    await say('person_limit', 'PATCH', path, { limit: 20.5 }),
    await say('person_suspend', 'PATCH', path, { suspended: true }),
    (await row(email))?.slice(-3),
    await say('person_remove', 'PATCH', path, removed),
    (await row(email))?.at(-1),
    await say('person_remove', 'PATCH', path, removed),
    await say('person_suspend', 'PATCH', path, { suspended: true }),
    await say('person_restore', 'PATCH', path, {
      removed: false,
      suspended: false,
    }),
    (await row(email))?.slice(-3),
    await row(invited),
    await say('person_remove', 'PATCH', `/people/${invited}`, removed),
    await row(invited),
    await say('person_remove', 'PATCH', `/people/${invited}`, removed),
    await say('person_purge', 'DELETE', `/people/${crypto.randomUUID()}`),
    await say('person_purge', 'DELETE', `/people/${env.LAB_ADMIN_EMAIL}`),
    await say('person_purge', 'DELETE', path),
    (await say('person_remove', 'PATCH', path, removed)).slice(0, 7),
    await say('person_purge', 'DELETE', path),
    await row(email),
    await say('person_purge', 'DELETE', path),
  ]).toEqual([
    `${shown} can spend $20.50 a month`,
    `Suspended ${shown}`,
    ['Suspended', '$0.00', '$20.50'],
    expect.stringMatching(
      /^Removed \S+\. Their chats are deleted on \w+ \d+, \d+\.$/
    ),
    expect.stringMatching(/^Removed, deleted on /),
    '{"error":"Person not found"}',
    '{"error":"Person not found"}',
    `${shown} can use Lab again`,
    ['Active', '$0.00', '$20.50'],
    ['Invited'],
    `Canceled the invite for ${invited}`,
    undefined,
    '{"error":"Person not found"}',
    '{"error":"Person not found"}',
    '{"error":"The admin can’t be removed"}',
    '{"error":"Remove this person first"}',
    'Removed',
    `Deleted ${shown} and everything they had`,
    undefined,
    '{"error":"Person not found"}',
  ]);
});
