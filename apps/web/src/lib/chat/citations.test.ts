import { expect, test } from 'vitest';

import { cited, withoutCitations } from './citations';

test('a link counts as a citation when it names the site of the page it opens', () => {
  expect([
    cited('foo.com', 'https://foo.com/bar'),
    cited('Foo.com', 'https://www.foo.com/?bar'),
    cited('foo.com', 'streamdown:incomplete-link'),
    cited('foo.com', 'https://foo.com'),
    cited('foo.com', 'https://barfoo.com/bar'),
    cited('foo.com', '/bar'),
    cited('foo', 'https://foo.com/bar'),
  ]).toEqual([true, true, true, false, false, false, false]);
});

test('citations are left out of plain text', () => {
  expect(
    withoutCitations(
      'Foo [foo.com](https://foo.com/a_(b)) [bar.com](https://bar.com/b). [Baz](https://baz.com/c)'
    )
  ).toBe('Foo. [Baz](https://baz.com/c)');
});
