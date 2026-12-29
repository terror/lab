import { afterAll, beforeEach, expect, test } from 'vitest';
import { cdp } from 'vitest/browser';

import { ago, duration, untilRun } from './time';

function setTimezone(timezoneId: string) {
  return cdp().send('Emulation.setTimezoneOverride', { timezoneId });
}

beforeEach(() => setTimezone('UTC'));

afterAll(() => setTimezone(''));

const now = new Date('2026-01-10T12:00:00Z').getTime();

function before(ms: number) {
  return ago(new Date(now - ms).toISOString(), now);
}

function relative(ms: number) {
  return untilRun(new Date(ms).toISOString(), 0);
}

test('result times read as short relative labels', () => {
  expect([
    before(30_000),
    before(5 * 60_000),
    before(3 * 3_600_000),
    before(30 * 3_600_000),
    before(4 * 86_400_000),
    before(30 * 86_400_000),
  ]).toEqual(['1m', '5m', '3h', 'Yesterday', 'Tue', 'Dec 11, 2025']);
});

test('next runs read as relative times', () => {
  expect([
    relative(6 * 86_400_000),
    relative(86_400_000),
    relative(3 * 3_600_000),
    relative(5 * 60_000),
    relative(10_000),
    relative(-3_600_000),
    relative(-86_400_000),
  ]).toEqual([
    'in 6 days',
    'tomorrow',
    'in 3 hours',
    'in 5 minutes',
    'this minute',
    '1 hour ago',
    'yesterday',
  ]);
});

test('times just short of the next unit do not count past it', () => {
  expect([
    before(3_580_000),
    before(23.7 * 3_600_000),
    relative(3_580_000),
    relative(23.7 * 3_600_000),
    untilRun(new Date(now + 23.7 * 3_600_000).toISOString(), now),
    relative(-3_580_000),
    relative(-23.7 * 3_600_000),
  ]).toEqual([
    '59m',
    '23h',
    'in 1 hour',
    'in 23 hours',
    'tomorrow',
    '1 hour ago',
    'yesterday',
  ]);
});

test('days are named by the calendar, not by hours', () => {
  const saturday = new Date(2026, 0, 10, 21);
  const monday = new Date(2026, 0, 12, 8);

  expect([
    untilRun(monday.toISOString(), saturday.getTime()),
    untilRun(saturday.toISOString(), monday.getTime()),
    ago(saturday.toISOString(), monday.getTime()),
  ]).toEqual(['in 2 days', '2 days ago', 'Sat']);
});

test('a day with an extra hour is still one day', async () => {
  await setTimezone('America/New_York');

  expect(
    ago(
      new Date(2026, 10, 1, 0, 30).toISOString(),
      new Date(2026, 10, 2).getTime()
    )
  ).toBe('Yesterday');
});

test('work durations read as short labels', () => {
  expect([
    duration(200),
    duration(42_000),
    duration(151_000),
    duration(3_840_000),
  ]).toEqual(['1s', '42s', '2m 31s', '1h 4m']);
});
