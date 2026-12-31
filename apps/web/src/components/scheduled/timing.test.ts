import { expect, test } from 'vitest';

import { type Timing, cronOf, timingOf } from './timing';

const standard: Timing = {
  date: 1,
  days: [1],
  kind: 'custom',
  time: '09:00',
};

test('common schedules can be picked, and unusual ones are custom', () => {
  const cases: [cron: string, timing: Partial<Timing>, picked?: string][] = [
    ['0 * * * *', { kind: 'hourly' }, '0 * * * *'],
    ['5 7 * * *', { kind: 'daily', time: '07:05' }, '5 7 * * *'],
    ['0 9 * * 0-6', { kind: 'daily' }, '0 9 * * *'],
    [
      '30 18 * * MON-wed,0',
      { days: [1, 2, 3, 0], kind: 'weekly', time: '18:30' },
      '30 18 * * 0,1,2,3',
    ],
    ['0 9 28 * *', { date: 28, kind: 'monthly' }, '0 9 28 * *'],
    [
      '2027-01-31T18:30',
      { kind: 'once', on: '2027-01-31', time: '18:30' },
      '2027-01-31T18:30',
    ],
    ['0 9 29 * *', {}],
    ['0 9 1 * 1', {}],
    ['0 9 * * 1#2', {}],
    ['0 9 1 1 *', {}],
    ['0 9,17 * * *', {}],
    ['*/15 * * * *', {}],
  ];

  expect(
    cases.map(([cron]) => [timingOf(cron), cronOf(timingOf(cron))])
  ).toEqual(
    cases.map(([, timing, picked]) => [{ ...standard, ...timing }, picked])
  );
});

test('an unfinished schedule has no times to run', () => {
  expect(
    [
      { kind: 'daily', time: '' },
      { days: [], kind: 'weekly' },
      { date: 0, kind: 'monthly' },
      { date: 29, kind: 'monthly' },
      { kind: 'once' },
    ].map((timing) => cronOf({ ...standard, ...timing } as Timing))
  ).toEqual([undefined, undefined, undefined, undefined, undefined]);
});
