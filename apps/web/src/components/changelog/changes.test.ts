import { expect, test } from 'vitest';

import { byMonth, changelog } from './changes';

const foo = {
  date: '2026-11-30',
  description: 'Foo the bar.',
  number: 9,
  title: 'Foo',
};

const bar = {
  date: '2026-12-01',
  description: 'Bar the baz.',
  number: 10,
  title: 'Bar',
  video: 'https://github.com/user-attachments/assets/b-1',
};

const baz = { ...foo, date: '2026-12-01', number: 11, title: 'Baz' };

test('changes are grouped by month and day', () => {
  expect(byMonth([baz, bar, foo])).toEqual([
    {
      count: 2,
      days: [{ changes: [baz, bar], date: '2026-12-01' }],
      month: '2026-12',
    },
    {
      count: 1,
      days: [{ changes: [foo], date: '2026-11-30' }],
      month: '2026-11',
    },
  ]);
});

test('each pull request is listed once', () => {
  const numbers = changelog.map(({ number }) => number);

  expect(numbers).toEqual([...new Set(numbers)]);
});
