import { expect, test } from 'bun:test';

import { cut } from './text';

test('cutting text never leaves half a character', () => {
  expect([1, 2, 3].map((length) => cut('a😀b', length))).toEqual([
    'a',
    'a',
    'a😀',
  ]);
});
