import { expect, test } from 'bun:test';

import { fileName } from './page';

test('a page is named after its title, or its site without one', () => {
  const url = 'https://foo.example/bar';

  const names = ['Foo: bar/baz\n', '', ' / ', 'f'.repeat(90)].map((title) =>
    fileName(title, url, 'md')
  );

  expect(names).toEqual([
    'Foo bar baz.md',
    'foo.example.md',
    'foo.example.md',
    `${'f'.repeat(80)}.md`,
  ]);
});
