import { expect, test } from 'bun:test';

import { table } from './table';

test('columns line up, also with wide characters and line breaks', () => {
  expect([
    table(['bar'], [], 'foo'),
    table(
      ['bar', 'baz', ''],
      [
        ['日本', '', 'bob'],
        ['a\nc', 'b', ''],
      ],
      'foo'
    ),
  ]).toEqual(['foo', 'bar   baz\n日本       bob\na c   b']);
});
