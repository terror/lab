import { expect, test } from 'vitest';

import { matchGroups, typedMention, typedSlash } from './typed-menu';

const mention = (draft: string) =>
  typedMention(draft, draft.length, ['Foo bar']);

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

test('an @ opens the menu until it names something already chosen', () => {
  expect(
    [
      '@',
      'foo (@b',
      '@foo b',
      '@foo bar',
      '@foo bar baz',
      '@foo bars',
      'foo@bar',
      '@ foo',
    ].map(mention)
  ).toEqual([
    { at: 0, query: '' },
    { at: 5, query: 'b' },
    { at: 0, query: 'foo b' },
    undefined,
    undefined,
    { at: 0, query: 'foo bars' },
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
