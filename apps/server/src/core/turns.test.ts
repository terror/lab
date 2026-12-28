import { expect, test } from 'bun:test';

import { takeTurns } from './turns';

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
