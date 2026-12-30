import { expect, test } from 'bun:test';

import { page } from './results';

test('a page keeps only the start of a long passage beside its text', () => {
  expect(page('foo'.repeat(300), 3, 700, { next: () => 'bar' })).toEqual({
    details: {
      end: 703,
      passage: 'foo'.repeat(200),
      start: 3,
      total: 900,
    },
    text: `${'foo'.repeat(233)}f\n\n[Showing characters 3–703 of 900. bar]`,
  });
});
