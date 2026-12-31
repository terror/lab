import { expect, test } from 'vitest';

import { parseTable, textFormat } from './text-files';

function check(text: string, expected: string[][]) {
  expect(parseTable(text, 2)).toEqual(expected);
}

test('tables are read with quotes, any separator and a limit', () => {
  check('foo,bar\r\n1,2\r\n3,4', [
    ['foo', 'bar'],
    ['1', '2'],
  ]);

  check('foo;"bar;\n""baz"""\n\n1;', [
    ['foo', 'bar;\n"baz"'],
    ['1', ''],
  ]);

  check('foo\tbar', [['foo', 'bar']]);
});

test('a file is shown by its extension', () => {
  expect(
    [
      'foo.CSV',
      'foo.md',
      'foo.txt',
      'foo.py',
      'foo.bin',
      'foo.constructor',
    ].map(textFormat)
  ).toEqual([
    { kind: 'table' },
    { kind: 'markdown' },
    { kind: 'plain' },
    { kind: 'code', language: 'python' },
    undefined,
    undefined,
  ]);
});
