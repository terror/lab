import { schema } from '@lab/db';
import { expect, jest, spyOn, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { signIn } from '../../test/auth';
import { call, create } from '../../test/client';
import { db } from './db';
import { every, owners, serial } from './records';

test('deleted chats keep their owner for late usage', async () => {
  const headers = await signIn();

  const id = await create(headers);

  const [row] = await db
    .select({ ownerId: schema.conversation.ownerId })
    .from(schema.conversation)
    .where(eq(schema.conversation.id, id));

  await call(headers, 'DELETE', `/conversations/${id}`);
  await call(headers, 'DELETE', `/trash/conversation/${id}`);

  expect(await owners([id])).toEqual(new Map([[id, row?.ownerId ?? '']]));
});

test('a periodic job runs one at a time, survives a failure, and finishes before it stops', async () => {
  spyOn(console, 'error').mockImplementation(() => undefined);

  const held = Promise.withResolvers<void>();

  const order: string[] = [];

  const runs = [
    async () => {
      throw new Error('foo');
    },
    async () => {
      await held.promise;
    },
    async () => undefined,
  ].entries();

  jest.useFakeTimers();

  const stop = every(
    10,
    async () => {
      const [index, run] = runs.next().value ?? [];

      order.push(`${index} started`);

      await run?.();

      order.push(`${index} finished`);
    },
    { immediately: true }
  );

  jest.advanceTimersByTime(20);

  const stopped = stop().then(() => order.push('stopped'));

  jest.advanceTimersByTime(10);

  jest.useRealTimers();

  held.resolve();

  await stopped;

  expect(order).toEqual([
    '0 started',
    '1 started',
    '1 finished',
    '2 started',
    '2 finished',
    'stopped',
  ]);
});

test('a flush waits only for work queued before it', async () => {
  const queue = serial();

  const order: string[] = [];

  queue.run(async () => {
    order.push('foo');
  });

  const flushed = queue.flush().then(() => order.push('flushed'));

  queue.run(async () => {
    order.push('bar');
  });

  await flushed;

  await queue.flush();

  expect(order).toEqual(['foo', 'flushed', 'bar']);
});
