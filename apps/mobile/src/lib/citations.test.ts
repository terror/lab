import { expect, test } from 'bun:test';

import { markCitations, withoutMark } from './citations';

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
