import { expect, test } from 'bun:test';

import {
  cited,
  markCitations,
  withoutCitations,
  withoutMark,
} from './citations';

test('a link counts as a citation when it names the site of the page it opens', () => {
  expect([
    cited('foo.com', 'https://foo.com/bar'),
    cited('Foo.com', 'https://www.foo.com/?bar'),
    cited('foo.com', 'streamdown:incomplete-link'),
    cited('foo.com', 'https://foo.com'),
    cited('foo.com', 'https://barfoo.com/bar'),
    cited('foo.com', '/bar'),
    cited('foo', 'https://foo.com/bar'),
    cited('foo.com', 'file://foo.com/bar'),
    cited('foo.com', 'javascript://foo.com/bar'),
  ]).toEqual([true, true, true, false, false, false, false, false, false]);
});

test('citations are left out of plain text', () => {
  expect(
    withoutCitations(
      'Foo [foo.com](https://foo.com/a_(b)) [bar.com](https://bar.com/b). [Baz](https://baz.com/c)'
    )
  ).toBe('Foo. [Baz](https://baz.com/c)');
});

test('a link named after its site is a source', () => {
  const marked = markCitations('Foo [bar.com](https://www.bar.com/a_(b)).');

  expect(marked).toBe('Foo [bar.com](cite:https://www.bar.com/a_(b)).');
  expect(withoutMark('cite:https://www.bar.com/')).toBe('https://www.bar.com/');
});

test.each([
  '[bar.com](https://foo.com/a)',
  '[bar.com](https://bar.com)',
  '[bar](https://bar.com/a)',
  '![bar.com](https://bar.com/a)',
  '`[bar.com](https://bar.com/a)`',
  '```md\n[bar.com](https://bar.com/a)\n```',
])('%s stays as it is', (markdown) => {
  expect(markCitations(markdown)).toBe(markdown);
});
