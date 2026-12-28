import { afterEach, expect, test, vi } from 'vitest';

import { spend } from './moment-budget';

vi.mock('./moments', () => ({
  moments: {
    'foo.bar': {
      budget: [
        { max: 3, per: 'ever' },
        { max: 2, per: 'day' },
      ],
      ms: 100,
      reduced: 'still',
      tier: 'run',
      use: 'Foo.',
    },
  },
}));

afterEach(() => {
  vi.useRealTimers();
});

const shot = spend as unknown as (id: string) => number | undefined;

test('two limits counted under one key each keep their own count', () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 10, 18, 9));

  const plays: boolean[] = [];

  const play = () => plays.push(shot('foo.bar') !== undefined);

  play();
  play();
  play();

  vi.setSystemTime(new Date(2026, 10, 19, 9));

  play();
  play();

  expect(plays).toEqual([true, true, false, true, false]);
});
