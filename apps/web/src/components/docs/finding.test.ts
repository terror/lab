import { expect, test } from 'vitest';

import { excerpt, find, placesIn } from './finding';

const page = {
  detail: 'qux',
  path: 'foo/bar',
  source:
    '# Foo\n\nOne [baz](https://example.com).\n\n## Bar\n\nTwo **baz** bob.',
  title: 'Foo',
};

test('finds the part of a page that has the most of what you typed', () => {
  const places = placesIn(page);

  const titles = (query: string) =>
    find(places, query).map(({ title }) => title);

  expect(titles('baz')).toEqual(['Foo', 'Bar']);
  expect(titles('how do I bob the baz')).toEqual(['Bar']);
  expect(titles('bar')).toEqual(['Bar']);
  expect(titles('quux')).toEqual([]);
});

test('an excerpt is plain text from around the match', () => {
  expect(excerpt('Two baz bob.', 'bob')).toBe('Two baz bob.');
});
