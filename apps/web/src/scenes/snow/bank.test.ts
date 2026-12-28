import { expect, test } from 'vitest';

import { groundDepth } from './bank';

function check(month: number, date: number, depth: number) {
  expect(groundDepth(new Date(2026, month - 1, date))).toBe(depth);
}

test('the ground is deepest at the turn of the year', () => {
  check(12, 1, 16);
  check(12, 16, 44);
  check(12, 31, 72);
  check(1, 31, 16);
  check(7, 1, 44);
});
