import { schema } from '@lab/db';
import { expect, test } from 'bun:test';
import { and, eq } from 'drizzle-orm';

import { signIn, signInAdmin } from '../../test/auth';
import {
  artifactChat,
  call,
  chat,
  create,
  saying,
  settle,
  spent,
} from '../../test/client';
import { prompts, script, toolCall } from '../../test/models';
import { person, say } from '../../test/people';
import { db } from '../core/db';
import { conversationOwner } from '../core/records';
import { env } from '../env';
import { blocked } from '../extensions';
import { table as tableText } from '../http/table';
import { usagePipeline } from './events';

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

  expect([
    await call(headers, 'GET', '/usage/budget'),
    await call(headers, 'PUT', '/usage/budget', { limit: 2 }),
    await call(headers, 'PUT', '/usage/budget', { limit: null }),
  ]).toEqual([
    { body: { cap: 20, limit: null, spent: 1.5 }, status: 200 },
    { body: { cap: 20, limit: 2, spent: 1.5 }, status: 200 },
    { body: { cap: 20, limit: null, spent: 1.5 }, status: 200 },
  ]);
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

function usageRow({
  input,
  name,
  output,
  responses,
}: Record<'input' | 'output' | 'responses', number> & { name: string }) {
  return [
    name,
    ...[responses, input, output].map((count) => count.toLocaleString('en-US')),
    '$0.00',
  ];
}

test('commands say what was used and what the budget is', async () => {
  const headers = await signIn();

  const said = saying(headers);

  const empty = await said('usage_list', 'GET', '/usage?days=30');

  await create(headers);

  await settle();

  const {
    body: { models, summary },
  } = await call(headers, 'GET', '/usage?days=30');

  expect([
    empty,
    await said('usage_list', 'GET', '/usage?days=30'),
    await said('usage_set_budget', 'PUT', '/usage/budget', { limit: 12.5 }),
    await said('usage_budget', 'GET', '/usage/budget'),
    await said('usage_remove_budget', 'PUT', '/usage/budget', { limit: null }),
  ]).toEqual([
    'Nothing used yet',
    tableText(
      ['Model', 'Answers', 'Tokens in', 'Tokens out', 'Cost'],
      [...models, { ...summary, name: 'Total' }].map(usageRow),
      ''
    ),
    'You spent $0.00 this month. Your budget is $12.50. The admin lets you spend $20.00.',
    'You spent $0.00 this month. Your budget is $12.50. The admin lets you spend $20.00.',
    'You spent $0.00 this month. You have no budget. The admin lets you spend $20.00.',
  ]);
});
