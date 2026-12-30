import { expect, spyOn, test } from 'bun:test';

import { every, serial, takeTurns } from './turns';

test('only so many tasks run at once, and a failed one gives up its turn', async () => {
  const inTurn = takeTurns(2);

  const running = new Set<number>();

  const seen = new Array<number>();

  const results = await Promise.allSettled(
    [1, 2, 3, 4, 5].map((id) =>
      inTurn(async () => {
        running.add(id);
        seen.push(running.size);

        await Bun.sleep(1);

        running.delete(id);

        if (id === 1) {
          throw new Error('foo');
        }

        return id;
      })
    )
  );

  expect({
    most: Math.max(...seen),
    results: results.map((result) =>
      result.status === 'fulfilled' ? result.value : result.status
    ),
  }).toEqual({ most: 2, results: ['rejected', 2, 3, 4, 5] });
});

test('a periodic job skips a turn while it runs, survives a failure, and finishes before it stops', async () => {
  spyOn(console, 'error').mockImplementation(() => undefined);

  const [started, held] = [
    Promise.withResolvers<void>(),
    Promise.withResolvers<void>(),
  ];

  const order: string[] = [];

  const runs = [
    async () => {
      throw new Error('foo');
    },
    async () => {
      started.resolve();

      await held.promise;
    },
  ].entries();

  const stop = every(
    1,
    async () => {
      const [index, run] = runs.next().value ?? [];

      order.push(`${index} started`);

      await run?.();

      order.push(`${index} finished`);
    },
    { immediately: true }
  );

  await started.promise;

  await Bun.sleep(20);

  const stopped = stop().then(() => order.push('stopped'));

  held.resolve();

  await stopped;

  expect(order).toEqual(['0 started', '1 started', '1 finished', 'stopped']);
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
