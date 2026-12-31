import { expect, test } from 'vitest';

import { travelDistance, travelTime } from './measures';

test.for([
  [100, 'en-CA', '100 m'],
  [2_250, 'en-CA', '2.3 km'],
  [100, 'en-US', '328 ft'],
  [2_250, 'en-US', '1.4 mi'],
  [2_250, 'en', '1.4 mi'],
] as const)('%d meters in %s reads %s', ([meters, locale, expected]) => {
  expect(travelDistance(meters, locale)).toBe(expected);
});

test.for([
  [3_540, '59 min'],
  [3_600, '1 hr'],
  [3_660, '1 hr 1 min'],
] as const)('%d seconds reads %s', ([seconds, expected]) => {
  expect(travelTime(seconds)).toBe(expected);
});
