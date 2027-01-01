import { expect, test } from 'bun:test';

import { dictated } from './dictation';

test('what you say replaces what was heard before it', () => {
  const cases: [Parameters<typeof dictated>, string][] = [
    [['', '', 'foo'], 'foo'],
    [['foo ', '', 'bar'], 'foo bar'],
    [['foo bar', 'bar', 'baz'], 'foo baz'],
    [['foo\n\nbar', 'foo', 'baz'], 'baz\n\nbar'],
  ];

  for (const [given, expected] of cases) {
    expect(dictated(...given)).toBe(expected);
  }
});
