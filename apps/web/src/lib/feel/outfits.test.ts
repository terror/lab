import type { Milestone } from '@/lib/data/milestones';
import { expect, test } from 'vitest';

import { outfitFor } from './outfits';

function worn(month: number, day: number, milestone: Milestone | null = null) {
  return outfitFor(new Date(2026, month - 1, day), milestone);
}

test('a milestone comes before Lab’s birthday, which comes before the month', () => {
  expect({
    birthday: [worn(10, 21), worn(10, 22), worn(10, 23)],
    milestones: [
      worn(10, 22, 'app'),
      worn(10, 22, 'chat'),
      worn(10, 22, 'run'),
    ],
    months: Array.from({ length: 12 }, (_, index) => worn(index + 1, 1)),
  }).toEqual({
    birthday: ['witch-hat', 'candle', 'witch-hat'],
    milestones: ['goggles', 'rosette', 'nightcap'],
    months: [
      'party-hat',
      'heart',
      undefined,
      'bunny-ears',
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      'witch-hat',
      undefined,
      'santa-hat',
    ],
  });
});
