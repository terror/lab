import { expect, test } from 'vitest';

import { toIslands } from './islands';

test('cards, diagrams, and citations become islands', () => {
  expect([
    toIslands('```card\nfoo\nbar\n```\n- baz\n\n  ~~~mermaid\n  bob', true),
    toIslands('[foo.com](https://foo.com/"a) [bar](https://foo.com/a)', false),
    toIslands('[foo.com](htt', true),
  ]).toEqual([
    '~~~island-card\n{"code":"foo\\nbar","id":"0","isIncomplete":false}\n~~~\n- baz  \n\n  ~~~island-mermaid\n  {"code":"bob","id":"1","isIncomplete":true}\n  ~~~',
    ':cite[foo.com]{href="https://foo.com/\\"a"} [bar](https://foo.com/a)',
    ':cite[foo.com]{href="streamdown:incomplete-link"}',
  ]);
});

test('code and finished text that was cut off stay as they are', () => {
  const kept = [
    '````md\n```card\n[foo.com](https://foo.com/a)\n````',
    '`[foo.com](https://foo.com/a)`',
    '[foo.com](htt',
  ];

  expect(kept.map((markdown) => toIslands(markdown, false))).toEqual(kept);
});

test('single line breaks become hard breaks', () => {
  expect(toIslands('foo\nbar\\\nbaz', false)).toBe('foo  \nbar\\\nbaz');
});
