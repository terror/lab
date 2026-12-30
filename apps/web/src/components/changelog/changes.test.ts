import { expect, test } from 'vitest';

import { byMonth, changelog, matching, parseChanges } from './changes';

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

test('changes are read from their files, newest first', () => {
  expect(
    parseChanges({
      '2026-11-30/9.md': '# Foo\n\nFoo the\nbar.\n',
      '2026-12-01/10.md': `# Bar\n\nBar the baz.\n\n${bar.video}\n`,
      '2026-12-01/11.md': '# Baz\n\nFoo the bar.\n',
    })
  ).toEqual([baz, bar, foo]);
});

test('files that aren’t a change fail', () => {
  expect(() => parseChanges({ 'foo.md': '# Foo\n\nBar.\n' })).toThrow(
    'changelog/foo.md isn’t named after its day and pull request'
  );

  expect(() =>
    parseChanges({ '2026-12-01/1.md': `# Foo\n\n${bar.video}\n` })
  ).toThrow(
    'changelog/2026-12-01/1.md isn’t a title, a description and at most one video'
  );
});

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

test('a search finds changes with every word', () => {
  expect(matching([baz, bar, foo], ' BAZ bar ')).toEqual([baz, bar]);
});

test('each pull request is listed once', () => {
  const numbers = changelog.map(({ number }) => number);

  expect(numbers).toEqual([...new Set(numbers)]);
});
