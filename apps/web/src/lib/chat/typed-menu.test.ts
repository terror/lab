import { expect, test } from 'vitest';

import { matchGroups, typedSlash } from './typed-menu';

const typed = (draft: string) => typedSlash(draft, draft.length);

test('a slash opens the menu only at the start of a word', () => {
  expect([
    typed('/'),
    typed(' /foo bar'),
    typed('foo /b'),
    typedSlash('/ foo', 1),
    typed('foo/bar'),
    typed('/foo/bar'),
    typed('/ foo'),
    typed('/foo\n'),
  ]).toEqual([
    { alone: true, at: 0, query: '' },
    { alone: true, at: 1, query: 'foo bar' },
    { alone: false, at: 4, query: 'b' },
    { alone: false, at: 0, query: '' },
    undefined,
    undefined,
    undefined,
    undefined,
  ]);
});

test('the closest names come first, and a match inside a word is a guess', () => {
  const groups = [
    {
      label: 'foo',
      options: [
        { name: 'bar baz' },
        { name: 'bazaar' },
        { name: 'bazbaz' },
        { name: 'bazbar' },
      ],
    },
    { label: 'bar', options: [{ name: 'foo', words: ['baz'] }] },
    { label: 'baz', options: [] },
  ];

  expect([
    matchGroups(groups, ''),
    matchGroups(groups, 'Baz'),
    matchGroups(groups, 'aar'),
    matchGroups(groups, 'bob'),
  ]).toEqual([
    { groups: groups.slice(0, 2), sure: true },
    {
      groups: [
        groups[1],
        {
          label: 'foo',
          options: [{ name: 'bazaar' }, { name: 'bazbaz' }, { name: 'bazbar' }],
        },
      ],
      sure: true,
    },
    { groups: [{ label: 'foo', options: [{ name: 'bazaar' }] }], sure: false },
    { groups: [], sure: false },
  ]);
});
