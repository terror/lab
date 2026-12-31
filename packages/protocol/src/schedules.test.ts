import { expect, test } from 'bun:test';

import { scheduleWords } from './schedules';

test('common schedules are put into words, and unusual ones are not', () => {
  const cases: [cron: string, words: string | undefined, timezone?: string][] =
    [
      ['* * * * *', 'Every minute'],
      ['*/15 * * * *', 'Every 15 minutes'],
      ['0 * * * *', 'Every hour'],
      ['0 */6 * * *', 'Every 6 hours'],
      ['0 0 * * *', 'Every day at 12:00 AM, UTC'],
      ['5 12 * * 0-6', 'Every day at 12:05 PM, UTC'],
      [
        '30 18,8 * * 1-5',
        'Every weekday at 8:30 AM and 6:30 PM, New York time',
        'America/New_York',
      ],
      [
        '0 9 * * MON,wed,5',
        'Every Monday, Wednesday, and Friday at 9:00 AM, UTC',
      ],
      ['0 9 * * 6-7', 'Every Saturday and Sunday at 9:00 AM, UTC'],
      ['0 9 1 * *', 'On the 1st of every month at 9:00 AM, UTC'],
      ['0 9 12 * *', 'On the 12th of every month at 9:00 AM, UTC'],
      [
        '0 9 23 12 *',
        'Every year on December 23 at 9:00 AM, Etc/GMT+5',
        'Etc/GMT+5',
      ],
      [
        '2027-01-01T15:05',
        'Once on Friday, January 1, 2027 at 3:05 PM, New York time',
        'America/New_York',
      ],
      ['2027-02-29T09:00', undefined],
      ['2027-01-01T24:00', undefined],
      ['2027-01-01T09:00Z', undefined],
      ['*/7 * * * *', undefined],
      ['5 * * * *', undefined],
      ['30 */6 * * *', undefined],
      ['0 9-17 * * *', undefined],
      ['0 9 31 * *', undefined],
      ['0 9 0 * *', undefined],
      ['0 9 1 * 1', undefined],
      ['0 9 1 JAN *', undefined],
      ['0 9 * 1 *', undefined],
      ['0 9 * * 1#2', undefined],
      ['0 9 * * 5-1', undefined],
      ['0 9 * * 1-3-5', undefined],
      ['0 0 9 * * 1', undefined],
    ];

  expect(
    cases.map(([cron, , timezone = 'UTC']) => [
      cron,
      scheduleWords(cron, timezone),
    ])
  ).toEqual(cases.map(([cron, words]) => [cron, words]));
});
