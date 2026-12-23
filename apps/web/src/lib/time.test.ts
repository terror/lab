import { expect, test } from 'vitest';

import { duration } from './time';

test('work durations read as short labels', () => {
  expect([
    duration(200),
    duration(42_000),
    duration(151_000),
    duration(3_840_000),
  ]).toEqual(['1s', '42s', '2m 31s', '1h 4m']);
});
