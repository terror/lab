import { schema } from '@lab/db';
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { asc, eq } from 'drizzle-orm';

import { signIn, signInAdmin } from '../../test/auth';
import { anotherWorkspace, call } from '../../test/client';
import { withoutOldKeys } from '../../test/old-keys';
import { db } from '../core/db';
import { policy } from '../core/policy';
import { FIRST_WORKSPACE } from '../core/workspaces';
import { env } from '../env';
import { eraseSelf } from '../people/removal';
import { access } from './access';
import { auth } from './auth';
import { enrolEveryone } from './memberships';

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

  const [user] = await db
    .update(schema.user)
    .set({ email })
    .where(eq(schema.user.email, email.toLowerCase()))
    .returning({ id: schema.user.id });

  return user?.id ?? '';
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

  const allowed = await join('Foo@Enrolled.com');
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
      userId: allowed,
      workspaceId: FIRST_WORKSPACE,
    },
    { email: 'older@enrolled.com', userId: allowed, workspaceId },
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
        userId: allowed,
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
        userId: allowed,
        workspaceId,
      },
      { ...member, email: 'waldo@invited.com' },
    ],
    suspended: 'suspended',
  });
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
      { allowedByServer: false, email: 'garply@enrolled.com', role: 'admin' },
    ],
    before: [
      { allowedByServer: true, email: 'foo@example.com', role: 'admin' },
      { allowedByServer: false, email: 'garply@enrolled.com', role: 'member' },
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

  await db.delete(table);

  const limits = await together(() =>
    call(admin, 'PATCH', `/people/${id}`, { limit: 5 })
  );

  const invites = await together(() =>
    call(admin, 'POST', '/people/invites', { email: 'fred@invited.com' })
  );

  expect({
    invites: invites.map(({ status }) => status).toSorted((a, b) => a - b),
    limits: new Set(limits.map(({ status }) => status)),
    rows: (await rows()).map(({ email, userId }) => ({ email, userId })),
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
    (await rows()).map(({ suspended, userId }) => ({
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

test('changing someone the server allows keeps them in when it stops', async () => {
  const admin = await signInAdmin();

  const change = async (email: string, body: object, undo?: object) => {
    const id = await join(email);

    await enrolEveryone();
    await call(admin, 'PATCH', `/people/${id}`, body);

    if (undo) {
      await call(admin, 'PATCH', `/people/${id}`, undo);
    }
  };

  await change('baz@enrolled.com', { limit: 5 });
  await change('corge@enrolled.com', { suspended: true }, { suspended: false });

  env.LAB_ALLOWED_EMAILS = [];

  expect([
    await access({ email: 'baz@enrolled.com', emailVerified: true }),
    await access({ email: 'corge@enrolled.com', emailVerified: true }),
  ]).toEqual(['active', 'active']);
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

  const { active, spendLimit } = await policy(id);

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

  expect({ here: { active, spendLimit }, out, rows: await rows() }).toEqual({
    here: { active: true, spendLimit: 20 },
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
