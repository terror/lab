import { expect, test } from 'vitest';

import { travelDistance } from './measures';

test.for([
  [100, 'en-CA', '100 m'],
  [2_250, 'en-CA', '2.3 km'],
  [100, 'en-US', '328 ft'],
  [2_250, 'en-US', '1.4 mi'],
  [2_250, 'en', '1.4 mi'],
] as const)('%d meters in %s reads %s', ([meters, locale, expected]) => {
  expect(travelDistance(meters, locale)).toBe(expected);
});
