import { expect, test } from 'vitest';

import { toIslands } from './islands';

const blocks = ['card', 'mermaid'];

test('cards, diagrams, and citations become islands', () => {
  expect([
    toIslands('```card\nfoo\nbar\n```\n- baz\n\n  ~~~mermaid\n  bob', {
      blocks,
      streaming: true,
    }),
    toIslands('[foo.com](https://foo.com/"a) [bar](https://foo.com/a)', {
      blocks,
      streaming: false,
    }),
    toIslands('[foo.com](htt', { blocks, streaming: true }),
  ]).toEqual([
    '~~~island-card\n{"code":"foo\\nbar","id":"0","isIncomplete":false}\n~~~\n- baz  \n\n  ~~~island-mermaid\n  {"code":"bob","id":"1","isIncomplete":true}\n  ~~~',
    ':cite[foo.com]{href="https://foo.com/\\"a"} [bar](https://foo.com/a)',
    ':cite[foo.com]{href="pending:link"}',
  ]);
});

test('code and finished text that was cut off stay as they are', () => {
  const kept = [
    '````md\n```card\n[foo.com](https://foo.com/a)\n````',
    '`[foo.com](https://foo.com/a)`',
    '[foo.com](htt',
  ];

  expect(
    kept.map((markdown) => toIslands(markdown, { blocks, streaming: false }))
  ).toEqual(kept);
});

test('single line breaks become hard breaks', () => {
  expect(toIslands('foo\nbar\\\nbaz', { blocks, streaming: false })).toBe(
    'foo  \nbar\\\nbaz'
  );
});

test('a line that could become a list or a heading waits for its text', () => {
  expect(
    ['foo\n-', 'foo\n==', 'foo\n-\n', 'foo\n- bar'].map((markdown) =>
      toIslands(markdown, { blocks, streaming: true })
    )
  ).toEqual(['foo  ', 'foo  ', 'foo  \n-  \n', 'foo  \n- bar']);
});
