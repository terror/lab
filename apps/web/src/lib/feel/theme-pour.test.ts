import { expect, test } from 'vitest';

import { poured } from './theme-pour';

function drawn(progress: number) {
  return Array.from({ length: 8 }, (_, row) =>
    Array.from({ length: 8 }, (__, column) =>
      poured(column, row, 8, progress) ? '#' : '.'
    ).join('')
  );
}

test('the pour thins out down the page and ends with every pixel down', () => {
  expect([0, 0.5, 1].map(drawn)).toEqual([
    Array(8).fill('........'),
    [
      '########',
      '########',
      '########',
      '.#.#.#.#',
      '#.#.#.#.',
      '........',
      '........',
      '........',
    ],
    Array(8).fill('########'),
  ]);
});
