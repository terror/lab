import { schema } from '@lab/db';
import { expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { signIn } from '../test/auth';
import { call, create } from '../test/client';
import { db } from './core/db';
import { toConversationId, toEntryId } from './core/ids';
import { conversationOwner } from './core/records';
import { FIRST_WORKSPACE } from './core/workspaces';

test('a first app, a hundredth chat and a hundredth run each count once, for a day', async () => {
  const headers = await signIn();

  const id = await create(headers);

  const ownerId = (await conversationOwner(id)) ?? '';

  const latest = async () =>
    (await call(headers, 'GET', '/milestones')).body.milestone;

  const run = async (count: number, taskId: number | null) => {
    await db.insert(schema.scheduledRun).values(
      Array.from({ length: count }, () => ({
        ownerId,
        quiet: false,
        reported: true,
        requestId: crypto.randomUUID(),
        status: 'done' as const,
        taskId,
      }))
    );

    return latest();
  };

  const none = await latest();

  await db.insert(schema.app).values({
    artifactId: 'foo',
    conversationId: id,
    entryId: toEntryId(1),
    ownerId,
    title: 'foo',
    updatedAt: new Date(Date.now() - 60_000),
    workspaceId: FIRST_WORKSPACE,
  });

  const app = await latest();

  await db.insert(schema.conversation).values(
    Array.from({ length: 99 }, (_, index) => ({
      aside: index === 0,
      id: toConversationId(2_000_000_000 + index),
      ownerId,
      workspaceId: FIRST_WORKSPACE,
    }))
  );

  const side = await latest();

  await db
    .update(schema.conversation)
    .set({ aside: false })
    .where(eq(schema.conversation.ownerId, ownerId));

  const chat = await latest();

  await db
    .update(schema.milestone)
    .set({ reachedAt: new Date(0) })
    .where(eq(schema.milestone.ownerId, ownerId));

  const past = await latest();

  const tasks = await db
    .insert(schema.scheduledTask)
    .values(
      ['foo', 'bar'].map((title) => ({
        cron: '0 9 * * *',
        description: 'foo',
        ownerId,
        prompt: 'foo',
        timezone: 'UTC',
        title,
        workspaceId: FIRST_WORKSPACE,
      }))
    )
    .returning({ id: schema.scheduledTask.id });

  const [foo = 0, bar = 0] = tasks.map((task) => task.id);

  const runs = [
    await run(100, null),
    await run(99, foo),
    await run(1, bar),
    await run(1, foo),
  ];

  expect({ app, chat, none, past, runs, side }).toEqual({
    app: 'app',
    chat: 'chat',
    none: null,
    past: null,
    runs: [null, null, null, 'run'],
    side: 'app',
  });
});
