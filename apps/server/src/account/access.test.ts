import { schema } from '@lab/db';
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { signIn, signInAdmin } from '../../test/auth';
import { call } from '../../test/client';
import { db } from '../core/db';
import { policy } from '../core/policy';
import { env } from '../env';
import { access } from './access';
import { allowed } from './auth';

const table = schema.workspaceMember;

type Standing = Awaited<ReturnType<typeof access>>;

beforeEach(async () => {
  env.LAB_ALLOWED_EMAILS = ['*@enrolled.com'];

  await db.delete(table);
});

afterEach(async () => {
  await db.delete(table);
});

async function join(email: string, emailVerified = true) {
  await signIn({ email, emailVerified });

  const [user] = await db
    .update(schema.user)
    .set({ email })
    .where(eq(schema.user.email, email.toLowerCase()))
    .returning({ id: schema.user.id });

  return user?.id ?? '';
}

test('an account gets the access its email gives', async () => {
  env.LAB_ADMIN_EMAIL = 'admin@others.com';
  env.LAB_ALLOWED_EMAILS = ['*@members.com'];

  const removed = { removedAt: new Date(0) };

  const suspended = { suspendedAt: new Date(0) };

  const cases: [Standing, string, object?, boolean?][] = [
    ['active', 'admin@others.com', removed],
    ['active', 'foo@members.com'],
    ['uninvited', 'bar@members.com', undefined, false],
    ['removed', 'baz@members.com', removed],
    ['suspended', 'qux@members.com', suspended],
    ['active', 'foo@asked.com', {}],
    ['active', 'Bar@Asked.com', {}],
    ['uninvited', 'baz@asked.com', {}, false],
    ['removed', 'qux@asked.com', removed],
    ['suspended', 'corge@asked.com', suspended],
    ['uninvited', 'foo@others.com'],
  ];

  const people = [];

  for (const [, email, row, emailVerified = true] of cases) {
    people.push({ email, emailVerified, id: await join(email, emailVerified) });

    if (row) {
      await db.insert(table).values({
        ...row,
        email: email.toLowerCase(),
      });
    }
  }

  const found = await Promise.all(
    people.map(async (person) => [
      await access(person),
      await allowed(person),
      (await policy(person.id)).active,
    ])
  );

  expect(found).toEqual(
    cases.map(([expected]) => [
      expected,
      expected === 'active',
      expected === 'active',
    ])
  );
});

test('changing an email ends the access the old one gave', async () => {
  const id = await join('changed@invited.com');

  await db.insert(table).values({ email: 'changed@invited.com' });

  await db
    .update(schema.user)
    .set({ email: 'changed@uninvited.com' })
    .where(eq(schema.user.id, id));

  expect((await policy(id)).active).toBe(false);
});

test('someone the server stops allowing is out until they are invited', async () => {
  const admin = await signInAdmin();

  const email = 'bar@enrolled.com';

  await join(email);

  const standing = () => access({ email, emailVerified: true });

  const before = await standing();

  env.LAB_ALLOWED_EMAILS = [];

  const { body } = await call(admin, 'GET', '/people');

  const during = await standing();

  const { status } = await call(admin, 'POST', '/people/invites', { email });

  expect({
    after: await standing(),
    before,
    during,
    invites: body.invites,
    status,
  }).toEqual({
    after: 'active',
    before: 'active',
    during: 'uninvited',
    invites: [],
    status: 201,
  });
});
