import type { Api, Model } from '@earendil-works/pi-ai';
import { schema } from '@lab/db';
import { expect, spyOn, test } from 'bun:test';
import { and, eq } from 'drizzle-orm';

import { signIn, signInAdmin } from '../../test/auth';
import {
  anotherWorkspace,
  artifactChat,
  call,
  chat,
  create,
  settle,
  spent,
} from '../../test/client';
import { prompts, script, toolCall } from '../../test/models';
import { withoutOldKeys } from '../../test/old-keys';
import { person, say, secondWorkspaceOf } from '../../test/people';
import { db } from '../core/db';
import { conversationOwner } from '../core/records';
import { FIRST_WORKSPACE } from '../core/workspaces';
import { env } from '../env';
import { blocked } from '../extensions';
import { workspaceModels } from '../models/models';
import { usagePipeline } from './events';
import { charge } from './helpers';
import { recentlyUsedModels } from './service';

test('usage is summarized from assistant responses', async () => {
  const headers = await signIn();

  const id = await create(headers);

  await settle();

  await db
    .delete(schema.usageEvent)
    .where(
      and(
        eq(schema.usageEvent.conversationId, id),
        eq(schema.usageEvent.kind, 'response')
      )
    );

  await usagePipeline.backfill();

  const { body } = await call(headers, 'GET', '/usage?days=7');

  const written = (
    await db
      .select({ cacheWrite: schema.usageEvent.cacheWrite })
      .from(schema.usageEvent)
      .where(eq(schema.usageEvent.conversationId, id))
  ).reduce((total, { cacheWrite }) => total + cacheWrite, 0);

  expect({
    conversations: body.conversations,
    days: body.daily.length,
    models: body.models,
    summary: body.summary,
  }).toEqual({
    conversations: [{ cost: 0, id, title: 'foo' }],
    days: 7,
    models: [
      {
        cost: 0,
        input: 39,
        maker: 'anthropic',
        model: 'anthropic/claude-haiku-5.5',
        name: 'anthropic/claude-haiku-5.5',
        output: 1,
        provider: 'vercel-ai-gateway',
        responses: 0,
      },
      {
        cost: 0,
        input: written,
        maker: 'anthropic',
        model: 'anthropic/claude-sonnet-5.5',
        name: 'anthropic/claude-sonnet-5.5',
        output: 1,
        provider: 'vercel-ai-gateway',
        responses: 1,
      },
    ],
    summary: { cost: 0, input: 39 + written, output: 2, responses: 1 },
  });
});

test('cached tokens count as input', async () => {
  const headers = await signIn();

  const id = await create(headers);

  await settle();

  await db
    .delete(schema.usageEvent)
    .where(eq(schema.usageEvent.conversationId, id));

  await db.insert(schema.usageEvent).values({
    cacheRead: 1,
    cacheWrite: 2,
    conversationId: id,
    cost: 0,
    createdAt: new Date(),
    input: 4,
    model: 'foo',
    output: 8,
    ownerId: (await conversationOwner(id)) ?? '',
    provider: 'bar',
    workspaceId: FIRST_WORKSPACE,
  });

  const { body } = await call(headers, 'GET', '/usage?days=1');

  expect({
    input: body.models.map((model: { input: number }) => model.input),
    summary: body.summary,
    tokens: body.daily.map((day: { tokens: number }) => day.tokens),
  }).toEqual({
    input: [7],
    summary: { cost: 0, input: 7, output: 8, responses: 1 },
    tokens: [15],
  });
});

test('copying an app is not counted as responses', async () => {
  const headers = await signIn();

  const id = await artifactChat(headers);

  const responses = async () => {
    await settle();

    return (await call(headers, 'GET', '/usage?days=1')).body.summary.responses;
  };

  const before = await responses();

  await call(headers, 'POST', `/conversations/${id}/artifacts/bar/copy`);

  expect({ after: await responses(), before }).toEqual({ after: 2, before: 2 });
});

test('models outside the catalog get a readable name', async () => {
  const headers = await signIn();

  const id = await create(headers);

  await settle();

  await db.insert(schema.usageEvent).values({
    cacheRead: 0,
    cacheWrite: 0,
    conversationId: id,
    cost: 0,
    createdAt: new Date(),
    input: 0,
    kind: 'image',
    model: 'foo/bar-1.5-baz',
    output: 0,
    ownerId: (await conversationOwner(id)) ?? '',
    provider: 'vercel-ai-gateway',
    workspaceId: FIRST_WORKSPACE,
  });

  const { body } = await call(headers, 'GET', '/usage?days=7');

  expect(
    body.models.map(({ model, name }: { model: string; name: string }) => [
      model,
      name,
    ])
  ).toEqual([
    ['anthropic/claude-haiku-5.5', 'anthropic/claude-haiku-5.5'],
    ['anthropic/claude-sonnet-5.5', 'anthropic/claude-sonnet-5.5'],
    ['foo/bar-1.5-baz', 'Bar 1.5 Baz'],
  ]);
});

test('a monthly budget tracks spend this month', async () => {
  await withoutOldKeys();

  const headers = await signIn();

  const id = await create(headers);

  await settle();

  await db
    .update(schema.usageEvent)
    .set({ cost: 1.5 })
    .where(
      and(
        eq(schema.usageEvent.conversationId, id),
        eq(schema.usageEvent.kind, 'response')
      )
    );

  const elsewhere = {
    monthlyLimit: 7,
    ownerId: (await conversationOwner(id)) ?? '',
    workspaceId: await anotherWorkspace(),
  };

  await db.insert(schema.spendBudget).values(elsewhere);

  expect([
    await call(headers, 'GET', '/usage/budget'),
    await call(headers, 'PUT', '/usage/budget', { limit: 2 }),
    await call(headers, 'PUT', '/usage/budget', { limit: null }),
  ]).toEqual([
    { body: { cap: 20, limit: null, spent: 1.5 }, status: 200 },
    { body: { cap: 20, limit: 2, spent: 1.5 }, status: 200 },
    { body: { cap: 20, limit: null, spent: 1.5 }, status: 200 },
  ]);

  expect(
    await db
      .select({
        monthlyLimit: schema.spendBudget.monthlyLimit,
        ownerId: schema.spendBudget.ownerId,
        workspaceId: schema.spendBudget.workspaceId,
      })
      .from(schema.spendBudget)
      .where(eq(schema.spendBudget.ownerId, elsewhere.ownerId))
  ).toEqual([elsewhere]);
});

test('a budget set twice at once is saved once', async () => {
  const headers = await signIn();

  const table = schema.spendBudget;

  const statuses = new Set<number>();

  for (let round = 0; round < 8; round += 1) {
    await db.delete(table);

    const { runs } = await db.transaction(async (tx) => {
      await tx.execute('lock table spend_budget in exclusive mode');

      const started = Array.from({ length: 8 }, () =>
        call(headers, 'PUT', '/usage/budget', { limit: 2 })
      );

      await Bun.sleep(50);

      return { runs: started };
    });

    for (const { status } of await Promise.all(runs)) {
      statuses.add(status);
    }
  }

  expect({
    limits: await db.select({ limit: table.monthlyLimit }).from(table),
    statuses,
  }).toEqual({ limits: [{ limit: 2 }], statuses: new Set([200]) });
});

test('usage days follow the person’s timezone', async () => {
  const headers = await signIn();

  const check = async (timeZone: string) => {
    await call(headers, 'PUT', '/schedules/timezone', { timezone: timeZone });

    const { body } = await call(headers, 'GET', '/usage?days=1');

    const date = new Intl.DateTimeFormat('en-CA', { timeZone }).format();

    expect(body.daily.map((day: { date: string }) => day.date)).toEqual([date]);
  };

  await check('Pacific/Kiritimati');
  await check('Etc/GMT+12');
});

test('trashed chats are left out of the most expensive chats', async () => {
  const headers = await signIn();

  const id = await create(headers);

  await call(headers, 'DELETE', `/conversations/${id}`);

  await settle();

  const { body } = await call(headers, 'GET', '/usage?days=7');

  expect(body.conversations).toEqual([]);
});

test('shared chats are left out of the most expensive chats once you can’t open them', async () => {
  const [owner, member] = await Promise.all([person(), person()]);

  const id = await chat(owner.headers, {
    content: 'foo',
    people: [member.id],
  });

  await say(member, id, '@Lab bar');
  await settle(id);

  const listed = async () =>
    (await call(member.headers, 'GET', '/usage?days=7')).body.conversations.map(
      (row: { id: number }) => row.id
    );

  const before = await listed();

  await call(member.headers, 'POST', `/conversations/${id}/leave`);

  expect([before, await listed()]).toEqual([[id], []]);
});

test('users other than the admin stop at the monthly limit', async () => {
  const headers = await signIn();

  const id = await create(headers);

  await settle();

  await spent(id);

  env.LAB_MONTHLY_LIMIT = 1;

  expect({
    admin: (
      await call(await signInAdmin(), 'POST', '/conversations', {
        content: 'foo',
      })
    ).status,
    user: await call(headers, 'POST', `/conversations/${id}/messages`, {
      content: 'foo',
    }),
  }).toEqual({
    admin: 201,
    user: {
      body: {
        error:
          'You’ve used this month’s $1.00 limit. Ask the admin to raise it.',
      },
      status: 402,
    },
  });
});

const usageOf = (
  id: number,
  cost: number,
  name: string,
  budget: { cap: number; limit: number }
) => ({
  budget: { ...budget, spent: cost },
  chats: [id],
  cost,
  daily: [cost],
  models: cost,
  name,
});

test('each workspace has its own usage and budget', async () => {
  await withoutOldKeys();

  const owner = await person();

  const { headers } = owner;

  const projectId = await secondWorkspaceOf(owner);

  const first = await chat(headers, { content: 'foo' });

  const second = await chat(headers, { content: 'foo', projectId });

  await spent(first, 1);
  await spent(second, 2);

  await call(headers, 'PUT', '/usage/budget', { limit: 3 });
  await call(headers, 'PUT', '/w/2/usage/budget', { limit: 4 });

  await db
    .update(schema.workspaceMember)
    .set({ monthlyLimit: 30 })
    .where(eq(schema.workspaceMember.email, `${owner.id}@bar.test`));

  spyOn(workspaceModels(2), 'getModel').mockReturnValue({
    name: 'bar',
  } as Model<Api>);

  const read = async (path: string) => {
    const { body } = await call(headers, 'GET', `${path}/usage?days=1`);

    return {
      budget: (await call(headers, 'GET', `${path}/usage/budget`)).body,
      chats: body.conversations.map(({ id }: { id: number }) => id),
      cost: body.summary.cost,
      daily: body.daily.map(({ cost }: { cost: number }) => cost),
      models: body.models.reduce(
        (total: number, { cost }: { cost: number }) => total + cost,
        0
      ),
      name: body.models.find(({ model }: { model: string }) => model === 'foo')
        .name,
    };
  };

  expect([await read(''), await read('/w/1'), await read('/w/2')]).toEqual([
    usageOf(first, 1, 'Foo', { cap: 20, limit: 3 }),
    usageOf(first, 1, 'Foo', { cap: 20, limit: 3 }),
    usageOf(second, 2, 'bar', { cap: 30, limit: 4 }),
  ]);
});

test('models count as used only in the workspace that used them', async () => {
  const { id: ownerId } = await person();

  await db.insert(schema.usageEvent).values({
    ...charge({ cost: 0, kind: 'response', model: 'corge', provider: 'bar' }),
    ownerId,
    workspaceId: await anotherWorkspace(),
  });

  const { body } = await call(await signInAdmin(), 'GET', '/workspace/models');

  const listed = [
    body.used,
    await recentlyUsedModels(1),
    await recentlyUsedModels(2),
  ].map((used) => used.some(({ id }: { id: string }) => id === 'corge'));

  expect(listed).toEqual([false, false, true]);
});

test('a run stops when its owner can’t use Lab', async () => {
  const id = await create(await signIn());

  await settle();
  await db.delete(schema.workspaceMember);

  expect(await blocked(id)).toBe(true);
});

test('a run stops once it reaches the monthly limit', async () => {
  const headers = await signIn();

  const id = await create(headers);

  await settle();

  await spent(id);

  const before = prompts.length;

  script(() => {
    env.LAB_MONTHLY_LIMIT = 1;

    return toolCall('artifact_create', {
      content: '<p>foo</p>',
      id: 'bar',
      title: 'Baz',
    });
  });

  await call(headers, 'POST', `/conversations/${id}/messages`, {
    content: 'foo',
  });

  await settle(id);

  expect(prompts.length - before).toBe(1);
});
