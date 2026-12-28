import type { Milestone } from '@/lib/data/milestones';
import { expect, test } from 'vitest';

import { outfitFor } from './outfits';

const scene = { outfit: { name: 'foo', pieces: [] } };

function worn(
  day: Date,
  options: {
    milestone?: Milestone;
    picked?: boolean;
    scene?: typeof scene;
  } = {}
) {
  return outfitFor({
    day,
    milestone: null,
    picked: false,
    scene,
    ...options,
  })?.name;
}

test('a milestone comes before Lab’s birthday, a picked scene, a holiday, and the scene of the season', () => {
  const birthday = new Date(2026, 9, 22);
  const christmas = new Date(2026, 11, 25);
  const summer = new Date(2026, 6, 1);

  expect({
    birthday: worn(birthday, { picked: true }),
    holiday: [worn(christmas), worn(christmas, { scene: undefined })],
    milestones: (['app', 'chat', 'run'] as const).map((milestone) =>
      worn(birthday, { milestone })
    ),
    none: worn(summer, { picked: true, scene: undefined }),
    picked: worn(christmas, { picked: true }),
    season: worn(summer),
  }).toEqual({
    birthday: 'candle',
    holiday: ['santa-hat', 'santa-hat'],
    milestones: ['goggles', 'rosette', 'nightcap'],
    none: undefined,
    picked: 'foo',
    season: 'foo',
  });
});

function shift(day: Date, by: number) {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate() + by);
}

function check(name: string, first: Date, last: Date) {
  expect([
    worn(shift(first, -1)) === name,
    worn(first),
    worn(last),
    worn(shift(last, 1)) === name,
  ]).toEqual([false, name, name, false]);
}

test('holidays begin and end on their own days', () => {
  check('heart', new Date(2027, 1, 14), new Date(2027, 1, 14));
  check('bunny-ears', new Date(2026, 3, 3), new Date(2026, 3, 6));
  check('bunny-ears', new Date(2027, 2, 26), new Date(2027, 2, 29));
  check('bunny-ears', new Date(2038, 3, 23), new Date(2038, 3, 26));
  check('witch-hat', new Date(2026, 9, 25), new Date(2026, 9, 31));
  check('santa-hat', new Date(2026, 11, 1), new Date(2026, 11, 30));
  check('party-hat', new Date(2026, 11, 31), new Date(2027, 0, 7));
});
