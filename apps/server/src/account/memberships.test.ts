import { schema } from '@lab/db';
import { afterEach, beforeEach, expect, spyOn, test } from 'bun:test';
import { asc, eq } from 'drizzle-orm';

import { signIn, signInAdmin } from '../../test/auth';
import { anotherWorkspace, call } from '../../test/client';
import { withoutOldKeys } from '../../test/old-keys';
import { db } from '../core/db';
import { allowance, policy } from '../core/policy';
import * as reports from '../core/report';
import type { Access } from '../core/standing';
import { FIRST_WORKSPACE } from '../core/workspaces';
import { env } from '../env';
import { eraseSelf } from '../people/removal';
import { access } from './access';
import { allowed, auth } from './auth';
import { enrolEveryone, seatEveryone } from './memberships';

const table = schema.workspaceMember;

beforeEach(async () => {
  env.LAB_ALLOWED_EMAILS = ['*@enrolled.com'];

  await db.delete(table);
});

afterEach(async () => {
  await db.delete(table);
});

async function join(email: string, emailVerified = true) {
  await signIn({ email, emailVerified });
  await db.delete(table).where(eq(table.email, email.toLowerCase()));

  const [user] = await db
    .update(schema.user)
    .set({ email })
    .where(eq(schema.user.email, email.toLowerCase()))
    .returning({ id: schema.user.id });

  return user?.id ?? '';
}

async function others() {
  return (await rows()).filter(({ email }) => email !== env.LAB_ADMIN_EMAIL);
}

function rows() {
  return db
    .select({
      allowedByServer: table.allowedByServer,
      email: table.email,
      limit: table.monthlyLimit,
      removed: table.removedAt,
      role: table.role,
      suspended: table.suspendedAt,
      userId: table.userId,
      workspaceId: table.workspaceId,
    })
    .from(table)
    .orderBy(asc(table.email));
}

test('everyone who can use Lab becomes a member of the first workspace', async () => {
  await signInAdmin();

  const [admin] = await db
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(eq(schema.user.email, env.LAB_ADMIN_EMAIL));

  const enrolled = await join('Foo@Enrolled.com');
  const invited = await join('bar@invited.com');

  const suspended = await join('baz@invited.com');
  const removed = await join('corge@invited.com');

  await join('qux@enrolled.com', false);
  await join('waldo@invited.com', false);
  await join('qux@uninvited.com');

  const workspaceId = await anotherWorkspace();

  const removedAt = new Date(0);

  const suspendedAt = new Date(0);

  await db.insert(table).values([
    {
      email: 'bar@invited.com',
      monthlyLimit: 5,
      role: 'admin',
      workspaceId: FIRST_WORKSPACE,
    },
    {
      email: 'baz@invited.com',
      role: 'admin',
      suspendedAt,
      workspaceId: FIRST_WORKSPACE,
    },
    { email: 'corge@invited.com', removedAt, workspaceId: FIRST_WORKSPACE },
    { email: 'waldo@invited.com', workspaceId: FIRST_WORKSPACE },
    {
      email: 'old@enrolled.com',
      userId: enrolled,
      workspaceId: FIRST_WORKSPACE,
    },
    { email: 'older@enrolled.com', userId: enrolled, workspaceId },
  ]);

  await enrolEveryone();
  await enrolEveryone();

  const member = {
    allowedByServer: false,
    limit: null,
    removed: null,
    role: 'member' as const,
    suspended: null,
    userId: null,
    workspaceId: FIRST_WORKSPACE,
  };

  expect({
    rows: await rows(),
    suspended: await access({ email: 'baz@invited.com', emailVerified: true }),
  }).toEqual({
    rows: [
      { ...member, email: 'bar@invited.com', limit: 5, userId: invited },
      {
        ...member,
        email: 'baz@invited.com',
        suspended: suspendedAt,
        userId: suspended,
      },
      {
        ...member,
        email: 'corge@invited.com',
        removed: removedAt,
        userId: removed,
      },
      {
        ...member,
        allowedByServer: true,
        email: 'foo@enrolled.com',
        userId: enrolled,
      },
      {
        ...member,
        allowedByServer: true,
        email: env.LAB_ADMIN_EMAIL,
        role: 'admin',
        userId: admin?.id ?? '',
      },
      { ...member, email: 'old@enrolled.com' },
      {
        ...member,
        email: 'older@enrolled.com',
        userId: enrolled,
        workspaceId,
      },
      { ...member, email: 'waldo@invited.com' },
    ],
    suspended: 'suspended',
  });
});

test('a seat gives everyone the access their email gave them', async () => {
  env.LAB_ADMIN_EMAIL = 'admin@others.com';
  env.LAB_ALLOWED_EMAILS = ['*@seats.com'];

  const removed = { removedAt: new Date(0) };

  const suspended = { suspendedAt: new Date(0) };

  const cases: [Access, string, object?, boolean?][] = [
    ['active', 'admin@others.com', removed],
    ['active', 'foo@seats.com'],
    ['uninvited', 'bar@seats.com', undefined, false],
    ['removed', 'baz@seats.com', removed],
    ['suspended', 'qux@seats.com', suspended],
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
        workspaceId: FIRST_WORKSPACE,
      });
    }
  }

  await seatEveryone();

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

  await db
    .insert(table)
    .values({ email: 'changed@invited.com', workspaceId: FIRST_WORKSPACE });

  await seatEveryone();

  await db
    .update(schema.user)
    .set({ email: 'changed@uninvited.com' })
    .where(eq(schema.user.id, id));

  await seatEveryone();

  expect((await policy(id)).active).toBe(false);
});

test('a start tries again for whoever it could not enrol', async () => {
  const emails = ['foo@retried.com', 'retried@enrolled.com'];

  const ids = new Array<string>();

  for (const email of emails) {
    ids.push(await join(email));
  }

  await db
    .insert(table)
    .values({ email: 'foo@retried.com', workspaceId: FIRST_WORKSPACE });

  await db.$client.unsafe(`
    create function refuse() returns trigger language plpgsql as
      'begin raise exception ''foo''; end';

    create trigger refuse before update on workspace_member
      for each row when (new.email = 'foo@retried.com')
      execute function refuse();
  `);

  const seats = () =>
    Promise.all(
      ids.map(async (id, index) => [
        await allowed({ email: emails[index], emailVerified: true, id }),
        (await policy(id)).active,
      ])
    );

  const during = new Array<boolean[][]>();

  spyOn(Bun, 'sleep').mockImplementation(async () => {
    during.push(await seats());

    await db.$client.unsafe('drop function refuse cascade');
  });

  await seatEveryone();

  expect({ after: await seats(), during }).toEqual({
    after: [
      [true, true],
      [true, true],
    ],
    during: [
      [
        [false, false],
        [true, true],
      ],
    ],
  });
});

test('a start says how many people lost access, and never who', async () => {
  const report = spyOn(reports, 'report').mockReturnValue();

  await join('twice@enrolled.com');

  const id = await join('thrice@enrolled.com');

  await db
    .update(schema.user)
    .set({ email: 'Twice@enrolled.com' })
    .where(eq(schema.user.id, id));

  await seatEveryone();

  expect(report.mock.calls).toEqual([
    [
      new Error(
        '1 person should have access to Lab but can’t use it. Restart Lab. If that doesn’t help, ask anyone Lab says isn’t invited to sign out and in again.'
      ),
    ],
  ]);
});

async function members() {
  return (await rows()).map(({ allowedByServer, email, role }) => ({
    allowedByServer,
    email,
    role,
  }));
}

test('a restart forgets who the server no longer allows, and moves the admin', async () => {
  env.LAB_ALLOWED_EMAILS = ['garply@enrolled.com', 'plugh@enrolled.com'];

  const admin = await signInAdmin();

  const id = await join('garply@enrolled.com');

  await join('plugh@enrolled.com');
  await enrolEveryone();
  await call(admin, 'PATCH', `/people/${id}`, { limit: 5 });

  const before = await members();

  env.LAB_ADMIN_EMAIL = 'garply@enrolled.com';
  env.LAB_ALLOWED_EMAILS = [];

  await enrolEveryone();

  expect({ after: await members(), before }).toEqual({
    after: [
      { allowedByServer: true, email: 'garply@enrolled.com', role: 'admin' },
    ],
    before: [
      { allowedByServer: true, email: 'foo@example.com', role: 'admin' },
      { allowedByServer: true, email: 'garply@enrolled.com', role: 'member' },
      { allowedByServer: true, email: 'plugh@enrolled.com', role: 'member' },
    ],
  });
});

async function together<T>(run: () => Promise<T>) {
  const started = await db.transaction(async (tx) => {
    await tx.execute('lock table workspace_member in exclusive mode');

    const runs = Array.from({ length: 8 }, run);

    await Bun.sleep(200);

    return { runs };
  });

  return Promise.all(started.runs);
}

test('people who sign in, are invited, or are changed at once are saved once', async () => {
  const admin = await signInAdmin();

  const id = await join('waldo@enrolled.com');

  const { internalAdapter } = await auth.$context;

  const sessions = await together(() => internalAdapter.createSession(id));

  await db.delete(table).where(eq(table.userId, id));

  const limits = await together(() =>
    call(admin, 'PATCH', `/people/${id}`, { limit: 5 })
  );

  const invites = await together(() =>
    call(admin, 'POST', '/people/invites', { email: 'fred@invited.com' })
  );

  expect({
    invites: invites.map(({ status }) => status).toSorted((a, b) => a - b),
    limits: new Set(limits.map(({ status }) => status)),
    rows: (await others()).map(({ email, userId }) => ({ email, userId })),
    sessions: sessions.map(({ userId }) => userId),
  }).toEqual({
    invites: [201, ...Array.from({ length: 7 }, () => 409)],
    limits: new Set([200]),
    rows: [
      { email: 'fred@invited.com', userId: null },
      { email: 'waldo@enrolled.com', userId: id },
    ],
    sessions: Array.from({ length: 8 }, () => id),
  });
});

test('locking out someone invited links their account once it is verified', async () => {
  const admin = await signInAdmin();

  const lockOut = async (email: string, verified: boolean) => {
    const id = await join(email, verified);

    await db.insert(table).values({ email, workspaceId: FIRST_WORKSPACE });
    await call(admin, 'PATCH', `/people/${id}`, { suspended: true });

    return id;
  };

  const verified = await lockOut('thud@invited.com', true);

  await lockOut('xyzzy@invited.com', false);

  expect(
    (await others()).map(({ suspended, userId }) => ({
      suspended: suspended !== null,
      userId,
    }))
  ).toEqual([
    { suspended: true, userId: verified },
    { suspended: true, userId: null },
  ]);
});

test('signing in makes someone a member', async () => {
  const userId = await join('grault@enrolled.com');

  const { internalAdapter } = await auth.$context;

  await internalAdapter.createSession(userId);

  expect(await rows()).toEqual([
    {
      allowedByServer: true,
      email: 'grault@enrolled.com',
      limit: null,
      removed: null,
      role: 'member',
      suspended: null,
      userId,
      workspaceId: FIRST_WORKSPACE,
    },
  ]);
});

test('someone the server stops allowing is out until they are invited', async () => {
  const admin = await signInAdmin();

  const email = 'bar@enrolled.com';

  await join(email);
  await enrolEveryone();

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

test('changing someone the server allows does not invite them', async () => {
  env.LAB_ALLOWED_EMAILS = ['*@listed.com'];

  const admin = await signInAdmin();

  const emails = [
    'foo@invited.com',
    'bar@listed.com',
    'baz@listed.com',
    'qux@listed.com',
    'corge@listed.com',
    'fred@listed.com',
  ];

  for (const email of emails) {
    await signIn({ email, emailVerified: true });
  }

  await call(admin, 'POST', '/people/invites', { email: 'foo@invited.com' });

  const users = await db
    .select({ email: schema.user.email, id: schema.user.id })
    .from(schema.user);

  const ids = new Map(users.map(({ email, id }) => [email, id]));

  const change = async (email: string, ...changes: object[]) => {
    const statuses = new Array<number>();

    for (const body of changes) {
      const path = `/people/${ids.get(email)}`;

      statuses.push((await call(admin, 'PATCH', path, body)).status);
    }

    return statuses;
  };

  const standings = () =>
    Promise.all(
      emails.map(async (email) => [
        email,
        await access({ email, emailVerified: true }),
      ])
    ).then(Object.fromEntries);

  const pause = [{ suspended: true }, { suspended: false }];

  await change('foo@invited.com', { limit: 5 }, ...pause);
  await change('bar@listed.com', { limit: 5 });
  await change('baz@listed.com', ...pause);
  await change('qux@listed.com', { removed: true }, { removed: false });
  await change('corge@listed.com', { suspended: true });
  await change('fred@listed.com', { removed: true });

  env.LAB_ALLOWED_EMAILS = [];

  await enrolEveryone();

  const refused = await change(
    'baz@listed.com',
    { limit: 5 },
    { suspended: true },
    { removed: true }
  );

  const stopped = await standings();

  await change('bar@listed.com', { suspended: false }, { removed: false });
  await change('corge@listed.com', { suspended: false });
  await change('fred@listed.com', { removed: false });

  const restored = await standings();

  env.LAB_ALLOWED_EMAILS = ['*@listed.com'];

  await enrolEveryone();

  expect({
    refused,
    restored,
    rows: (await others()).map(({ allowedByServer, email, limit }) => [
      email,
      allowedByServer,
      limit,
    ]),
    stopped,
  }).toEqual({
    refused: [404, 404, 404],
    restored: {
      'bar@listed.com': 'uninvited',
      'baz@listed.com': 'uninvited',
      'corge@listed.com': 'active',
      'foo@invited.com': 'active',
      'fred@listed.com': 'active',
      'qux@listed.com': 'uninvited',
    },
    rows: [
      ['bar@listed.com', true, 5],
      ['baz@listed.com', true, null],
      ['corge@listed.com', false, null],
      ['foo@invited.com', false, 5],
      ['fred@listed.com', false, null],
      ['qux@listed.com', true, null],
    ],
    stopped: {
      'bar@listed.com': 'uninvited',
      'baz@listed.com': 'uninvited',
      'corge@listed.com': 'suspended',
      'foo@invited.com': 'active',
      'fred@listed.com': 'removed',
      'qux@listed.com': 'uninvited',
    },
  });
});

test('deleting an account the server allows does not invite it', async () => {
  const email = 'fred@enrolled.com';

  await eraseSelf({ email, id: await join(email) });

  expect(
    (await rows()).map(({ allowedByServer, removed }) => ({
      allowedByServer,
      removed: removed !== null,
    }))
  ).toEqual([{ allowedByServer: true, removed: true }]);
});

test('an account that is not verified does not take a seat from one that is', async () => {
  env.LAB_ALLOWED_EMAILS = ['*@twins.com'];

  const userId = await join('foo@twins.com');

  const id = await join('bar@twins.com', false);

  await db
    .update(schema.user)
    .set({ email: 'Foo@twins.com' })
    .where(eq(schema.user.id, id));

  await enrolEveryone();
  await enrolEveryone();

  expect((await others()).map((row) => row.userId)).toEqual([userId]);
});

test('being in another workspace does not count here', async () => {
  await withoutOldKeys();

  const admin = await signInAdmin();

  const email = 'foo@elsewhere.com';

  const id = await join(email);

  const other = await join('bar@elsewhere.com');

  const workspaceId = await anotherWorkspace();

  const removedAt = new Date(0);

  const [, , elsewhere] = await db
    .insert(table)
    .values([
      { email, monthlyLimit: 5, removedAt, workspaceId },
      { email: 'bar@elsewhere.com', workspaceId },
      { email: 'baz@elsewhere.com', workspaceId },
    ])
    .returning({ id: table.id });

  const { body } = await call(admin, 'GET', '/people');

  const out = {
    access: await access({ email, emailVerified: true }),
    canceled: await call(admin, 'DELETE', `/people/invites/${elsewhere?.id}`),
    erased: await call(admin, 'DELETE', `/people/${id}`),
    invites: body.invites,
    removed: body.removed,
  };

  await call(admin, 'POST', '/people/invites', { email });

  const here = await allowance({ userId: id, workspaceId: FIRST_WORKSPACE });

  for (const removed of [true, false, true]) {
    await call(admin, 'PATCH', `/people/${id}`, { removed });
  }

  await call(admin, 'DELETE', `/people/${id}`);
  await eraseSelf({ email: 'bar@elsewhere.com', id: other });

  const row = {
    allowedByServer: false,
    limit: null,
    removed: null,
    role: 'member' as const,
    suspended: null,
    userId: null,
    workspaceId,
  };

  expect({ here, out, rows: await others() }).toEqual({
    here: { active: true, limit: 20 },
    out: {
      access: 'uninvited',
      canceled: { body: { error: 'Invite not found' }, status: 404 },
      erased: { body: { error: 'Person not found' }, status: 404 },
      invites: [],
      removed: [],
    },
    rows: [
      { ...row, email: 'bar@elsewhere.com' },
      { ...row, email: 'baz@elsewhere.com' },
      { ...row, email, limit: 5, removed: removedAt },
    ],
  });
});
