import { expect, test } from 'bun:test';

import { table } from './table';

test('columns line up, also with wide characters', () => {
  expect([
    table(['bar'], [], 'foo'),
    table(
      ['bar', 'baz', ''],
      [
        ['日本', '', 'bob'],
        ['a', 'b', ''],
      ],
      'foo'
    ),
  ]).toEqual(['foo', 'bar   baz\n日本       bob\na     b']);
});
