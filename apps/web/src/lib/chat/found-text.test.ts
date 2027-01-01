import { expect, test } from 'vitest';

import { entryRanges, foundPattern, foundRanges } from './found-text';
import type { Row } from './rows';

function element(html: string) {
  const root = document.createElement('div');

  root.innerHTML = html;

  return root;
}

function finds(query: string, words: string[], expected: string[]) {
  const pattern = foundPattern(query, words);

  const root = element('<p>Foo <b>b</b>ar</p><p>bars a.b axb</p>');

  expect(pattern && foundRanges(root, pattern).map(String)).toEqual(expected);
}

test('found text is matched across formatting but not across words', () => {
  finds('foo bar', [], ['Foo bar']);
  finds('"bar"', [], ['bar', 'bar']);
  finds('qux', ['bar'], ['bar']);
  finds('a.b', [], ['a.b']);
});

test('line numbers and buttons are not part of the text', () => {
  const root = element(
    '<pre><span aria-hidden="true">1</span><button>foo</button>foo 1</pre>'
  );

  expect(foundRanges(root, /foo|1/g).map(String)).toEqual(['foo', '1']);
});

test('a match in a reply made of several messages is found in its own part', () => {
  const root = element(
    '<p data-part="0" data-quotable>foo</p><p data-part="1" data-quotable>FOO</p>'
  );

  const span = { end: 1, start: 0 };

  const row: Row = {
    entryId: 1,
    key: 'bar',
    kind: 'assistant',
    model: { id: 'bar', provider: 'baz' },
    parts: [],
    rounds: [
      { at: 0, entryId: 1, parts: 1, span },
      { at: 1, entryId: 2, parts: 1, span },
    ],
    span,
    state: 'saved',
  };

  expect(entryRanges(root, row, 2, /foo/gi).map(String)).toEqual(['FOO']);
});
