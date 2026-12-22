import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { schema } from '@lab/db';
import { expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { signIn, signInAdmin } from '../../test/auth';
import { call, raw, settle } from '../../test/client';
import { script } from '../../test/models';
import { access } from '../account/auth';
import { connectorState } from '../connectors/connections';
import { db } from '../core/db';
import { conversationOwner } from '../core/records';
import { checkSpend } from '../usage/spend';

const person = { email: 'foo@quux.com', emailVerified: true };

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

  const chat = await call(headers, 'POST', '/conversations', {
    content: 'foo',
  });

  const signal = await asked.promise;

  const [user] = await db
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(eq(schema.user.email, person.email));

  const ownerId = user?.id ?? '';

  const [connector] = await db
    .insert(schema.connector)
    .values({ name: 'foo', ownerId, url: 'http://127.0.0.1:1' })
    .returning({ id: schema.connector.id });

  await db.insert(schema.scheduledTask).values({
    cron: '0 9 * * *',
    description: 'foo',
    nextRunAt: new Date('2026-01-01T09:00:00Z'),
    ownerId,
    prompt: 'bar',
    timezone: 'UTC',
    title: 'baz',
  });

  const stream = await raw(headers, `/conversations/${chat.body.id}/events`);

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
  await settle(chat.body.id);

  const during = {
    access: await access(person),
    chats: (await call(headers, 'GET', '/conversations')).status,
    connector: connectorState(connector?.id ?? 0),
    spend: await checkSpend(ownerId).catch(String),
    stopped: signal?.aborted,
    suspended,
  };

  const restored = await change(false);

  const [task] = await db
    .select({ nextRunAt: schema.scheduledTask.nextRunAt })
    .from(schema.scheduledTask)
    .where(eq(schema.scheduledTask.ownerId, ownerId));

  const after = {
    access: await access(person),
    chats: (await call(headers, 'GET', '/conversations')).status,
    later: Number(task?.nextRunAt) > Date.now(),
    suspended: restored,
  };

  await db.delete(schema.workspaceMember);

  expect({ after, during }).toEqual({
    after: { access: 'active', chats: 401, later: true, suspended: false },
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

  const { body } = await call(headers, 'POST', '/conversations', {
    content: 'foo',
  });

  await settle(body.id);

  const ownerId = (await conversationOwner(body.id)) ?? '';

  await db.insert(schema.usageEvent).values({
    cacheRead: 0,
    cacheWrite: 0,
    conversationId: body.id,
    cost: 25,
    createdAt: new Date(),
    input: 0,
    model: 'foo',
    output: 0,
    ownerId,
    provider: 'foo',
  });

  const listed = async (method: string, change?: object) => {
    const path = method === 'GET' ? '/people' : `/people/${ownerId}`;

    const { limit, spent } = (
      await call(admin, method, path, change)
    ).body.people.find(({ id }: { id: string }) => id === ownerId);

    return {
      blocked: await checkSpend(ownerId).then(() => false, String),
      limit,
      spent,
    };
  };

  const before = await listed('GET');

  const raised = await listed('PATCH', { limit: 30 });

  await db.delete(schema.workspaceMember);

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
