import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { schema } from '@lab/db';
import { afterEach, expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { idOf, signIn, signInAdmin } from '../../test/auth';
import { call, chat, raw, settle, spent } from '../../test/client';
import { script } from '../../test/models';
import { access } from '../account/access';
import { enrolEveryone } from '../account/memberships';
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

  const [user] = await db
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(eq(schema.user.email, person.email));

  const ownerId = user?.id ?? '';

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

  await enrolEveryone();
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
