import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { schema } from '@lab/db';
import { afterEach, expect, test } from 'bun:test';
import { asc, eq } from 'drizzle-orm';

import { idOf, signIn, signInAdmin } from '../../test/auth';
import { call, chat, raw, settle, spent } from '../../test/client';
import { script } from '../../test/models';
import { access } from '../account/access';
import { connectorState, refreshConnector } from '../connectors/connections';
import { db } from '../core/db';
import { conversationOwner } from '../core/records';
import { env } from '../env';
import { checkSpend } from '../usage/spend';

const person = { email: 'foo@quux.com', emailVerified: true };

afterEach(async () => {
  await db.delete(schema.workspaceMember);
});

async function ownWork(ownerId: string) {
  const [connector] = await db
    .insert(schema.connector)
    .values({
      name: 'foo',
      ownerId,
      url: 'http://127.0.0.1:1',
    })
    .returning();

  await db.insert(schema.scheduledTask).values({
    cron: '0 9 * * *',
    description: 'foo',
    nextRunAt: new Date('2026-01-01T09:00:00Z'),
    ownerId,
    prompt: 'bar',
    timezone: 'UTC',
    title: 'baz',
  });

  return connector!;
}

async function resumed(ownerId: string, connectorId: number) {
  while (['connecting', 'off'].includes(connectorState(connectorId).kind)) {
    await Bun.sleep(5);
  }

  const [task] = await db
    .select({ nextRunAt: schema.scheduledTask.nextRunAt })
    .from(schema.scheduledTask)
    .where(eq(schema.scheduledTask.ownerId, ownerId));

  return {
    connector: connectorState(connectorId).kind,
    later: Number(task?.nextRunAt) > Date.now(),
  };
}

test('suspending someone locks them out and stops their work until restored', async () => {
  const admin = await signInAdmin();

  const headers = await signIn(person);

  const asked = Promise.withResolvers<AbortSignal | undefined>();

  script(async (_context, options) => {
    asked.resolve(options?.signal);

    await new Promise((resolve) => {
      options?.signal?.addEventListener('abort', resolve, { once: true });
    });

    return fauxAssistantMessage('bar');
  });

  const created = await call(headers, 'POST', '/conversations', {
    content: 'foo',
  });

  const signal = await asked.promise;

  const ownerId = await idOf(headers);

  const connector = await ownWork(ownerId);

  const stream = await raw(headers, `/conversations/${created.body.id}/events`);

  const reader = stream.body?.getReader();

  await reader?.read();

  const closed = async (): Promise<boolean> =>
    (await reader?.read())?.done !== false || closed();

  const change = async (suspended: boolean) => {
    const { body } = await call(admin, 'PATCH', `/people/${ownerId}`, {
      suspended,
    });

    return body.people.find(({ id }: { id: string }) => id === ownerId)
      .suspended;
  };

  const suspended = await change(true);

  await closed();
  await settle(created.body.id);

  const during = {
    access: await access(person),
    chats: (await call(headers, 'GET', '/conversations')).status,
    connector: connectorState(connector.id),
    spend: await checkSpend(ownerId).catch(String),
    stopped: signal?.aborted,
    suspended,
  };

  const restored = await change(false);

  const after = {
    access: await access(person),
    chats: (await call(headers, 'GET', '/conversations')).status,
    suspended: restored,
    ...(await resumed(ownerId, connector.id)),
  };

  expect({ after, during }).toEqual({
    after: {
      access: 'active',
      chats: 401,
      connector: 'error',
      later: true,
      suspended: false,
    },
    during: {
      access: 'suspended',
      chats: 401,
      connector: { kind: 'off' },
      spend: 'Error: This account can’t use Lab',
      stopped: true,
      suspended: true,
    },
  });
});

test('someone invited back gets their connectors, and no run they missed', async () => {
  const email = 'bar@quux.com';

  const headers = await signIn({ email, emailVerified: true });

  const ownerId = await idOf(headers);

  const connector = await ownWork(ownerId);

  env.LAB_ALLOWED_EMAILS = [];

  await refreshConnector(connector);

  const out = connectorState(connector.id);

  await call(await signInAdmin(), 'POST', '/people/invites', { email });

  expect([out, await resumed(ownerId, connector.id)]).toEqual([
    { kind: 'off' },
    { connector: 'error', later: true },
  ]);
});

test('the admin can’t be suspended', async () => {
  const admin = await signInAdmin();

  const { body } = await call(admin, 'GET', '/people');

  expect(
    await call(admin, 'PATCH', `/people/${body.people[0].id}`, {
      suspended: true,
    })
  ).toEqual({ body: { error: 'The admin can’t be suspended' }, status: 403 });
});

test('each person has their own monthly limit', async () => {
  const admin = await signInAdmin();

  const headers = await signIn({
    email: 'foo@grault.com',
    emailVerified: true,
  });

  const conversationId = await chat(headers, { content: 'foo' });

  const ownerId = (await conversationOwner(conversationId)) ?? '';

  await spent(conversationId, 25);

  const listed = async (method: string, change?: object) => {
    const path = method === 'GET' ? '/people' : `/people/${ownerId}`;

    const found = (await call(admin, method, path, change)).body.people.find(
      ({ id }: { id: string }) => id === ownerId
    );

    return {
      blocked: await checkSpend(ownerId).then(() => false, String),
      limit: found.limit,
      spent: found.spent,
    };
  };

  const before = await listed('GET');

  const raised = await listed('PATCH', { limit: 30 });

  expect({ before, raised }).toEqual({
    before: {
      blocked:
        'Error: You’ve used this month’s $20.00 limit. Ask the admin to raise it.',
      limit: 20,
      spent: 25,
    },
    raised: { blocked: false, limit: 30, spent: 25 },
  });
});

async function rows() {
  const members = await db
    .select()
    .from(schema.workspaceMember)
    .orderBy(asc(schema.workspaceMember.email));

  return members.map(({ allowedByServer, email, monthlyLimit }) => [
    email,
    allowedByServer,
    monthlyLimit,
  ]);
}

async function together<T>(run: () => Promise<T>) {
  const started = await db.transaction(async (tx) => {
    await tx.execute('lock table workspace_member in exclusive mode');

    const runs = Array.from({ length: 8 }, run);

    await Bun.sleep(200);

    return { runs };
  });

  return Promise.all(started.runs);
}

test('people who are invited or changed at once are saved once', async () => {
  const admin = await signInAdmin();

  const id = await idOf(
    await signIn({ email: 'waldo@invited.com', emailVerified: true })
  );

  const limits = await together(() =>
    call(admin, 'PATCH', `/people/${id}`, { limit: 5 })
  );

  const invites = await together(() =>
    call(admin, 'POST', '/people/invites', { email: 'fred@invited.com' })
  );

  expect({
    invites: invites.map(({ status }) => status).toSorted((a, b) => a - b),
    limits: new Set(limits.map(({ status }) => status)),
    rows: await rows(),
  }).toEqual({
    invites: [201, ...Array.from({ length: 7 }, () => 409)],
    limits: new Set([200]),
    rows: [
      ['fred@invited.com', false, null],
      ['waldo@invited.com', true, 5],
    ],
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

  expect({
    refused,
    restored,
    rows: await rows(),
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
