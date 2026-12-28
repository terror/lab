import { expect, test } from 'vitest';

import { usageYear } from './usage-year';

function days(tokens: number[]) {
  return tokens.map((count, index) => ({
    cost: 0,
    date: `2026-01-${String(index + 1).padStart(2, '0')}`,
    tokens: count,
  }));
}

test('used days split into four even steps, apart from unused days and days before the first', () => {
  const { cells, keyed, used } = usageYear(
    days([0, 1, 0, 2, 3, 4, 5, 6, 7, 1_000])
  );

  expect({
    cells: cells.map(({ level, row, week }) => [week, row, level]),
    keyed,
    used,
  }).toEqual({
    cells: [
      [0, 3, undefined],
      [0, 4, 1],
      [0, 5, 0],
      [0, 6, 1],
      [1, 0, 2],
      [1, 1, 2],
      [1, 2, 3],
      [1, 3, 3],
      [1, 4, 4],
      [1, 5, 4],
    ],
    keyed: true,
    used: 8,
  });
});

test('a few used days share one step', () => {
  const { cells, keyed } = usageYear(days([1, 1_000]));

  expect([keyed, ...cells.map(({ level }) => level)]).toEqual([false, 3, 3]);
});

test('the sentence names the weekdays that stand out', () => {
  expect(
    [1, 14, 8, 9].map(
      (length) => usageYear(days(Array.from({ length }, () => 1))).sentence
    )
  ).toEqual([
    'You used Lab on 1 day. Each day you use it fills a square.',
    'You used Lab on 14 days.',
    'You used Lab on 8 days, most often on Thursdays.',
    'You used Lab on 9 days, most often on Thursdays and Fridays.',
  ]);
});
