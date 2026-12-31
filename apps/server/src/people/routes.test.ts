import { schema } from '@lab/db';
import { beforeEach, expect, spyOn, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { signIn, signInAdmin } from '../../test/auth';
import { call } from '../../test/client';
import { access } from '../account/access';
import { db } from '../core/db';
import * as standings from '../core/standing';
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
  await matches('sam@bar.com', ['Sam@bar.com', 'sam@bar.com'], [403, 200]);

  await matches(
    'pat@bar.com',
    ['Pat@bar.com', 'pat@bar.com'],
    [200, 403],
    'pat@bar.com'
  );
});

test('the server’s settings decide who its admin is, whatever is stored', async () => {
  env.LAB_ALLOWED_EMAILS = ['*'];

  const former = await signIn({ email: 'quux@bar.com', emailVerified: true });

  const admin = await signInAdmin();

  await db
    .update(schema.workspaceMember)
    .set({ role: 'admin' })
    .where(eq(schema.workspaceMember.email, 'quux@bar.com'));

  await db
    .update(schema.workspaceMember)
    .set({ role: 'member' })
    .where(eq(schema.workspaceMember.email, env.LAB_ADMIN_EMAIL));

  expect([
    (await call(former, 'GET', '/people')).status,
    (await call(admin, 'GET', '/people')).status,
  ]).toEqual([403, 200]);
});

test('an admin of the workspace is not an admin of the server', async () => {
  env.LAB_ALLOWED_EMAILS = ['*'];

  const headers = await signIn();

  const statuses = async () => {
    const replies = await Promise.all([
      call(headers, 'GET', '/people'),
      call(headers, 'GET', '/workspace/models'),
      call(headers, 'GET', '/providers'),
      call(headers, 'PATCH', '/people/foo', { suspended: true }),
      call(headers, 'DELETE', '/people/foo'),
      call(headers, 'POST', '/people/links', { email: 'foo@bar.com' }),
    ]);

    return replies.map(({ status }) => status);
  };

  const member = await statuses();

  spyOn(standings, 'roleIn').mockReturnValue('admin');

  expect({ admin: await statuses(), member }).toEqual({
    admin: [200, 200, 403, 403, 403, 403],
    member: [403, 403, 403, 403, 403, 403],
  });
});
