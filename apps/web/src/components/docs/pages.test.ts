import { expect, test } from 'vitest';

import { docs, parseDocs } from './pages';

test('pages follow the order of the contents and link to each other', () => {
  expect(
    parseDocs({
      'README.md':
        '# Foo\n\nbar\n\n## Baz\n\n- [Bob](a/bob.md): One\n  line.\n- [Qux](b/qux.md): Two.\n',
      'a/bob.md': '[qux](../b/qux.md#foo) [out](https://example.com)',
      'b/qux.md': '[all](../README.md)',
    })
  ).toEqual({
    intro: '# Foo\n\nbar\n\n',
    sections: [
      {
        name: 'Baz',
        pages: [
          {
            detail: 'One line.',
            path: 'a/bob',
            source: '[qux](/docs/b/qux#foo) [out](https://example.com)',
            title: 'Bob',
          },
          {
            detail: 'Two.',
            path: 'b/qux',
            source: '[all](/docs)',
            title: 'Qux',
          },
        ],
      },
    ],
  });
});

test('pages nobody can reach and links that go nowhere fail', () => {
  expect(() => parseDocs({ 'README.md': '# Foo', 'bar.md': '' })).toThrow(
    'docs/bar.md isn’t listed in docs/README.md'
  );

  expect(() => parseDocs({ 'README.md': '[bar](bar.md)' })).toThrow(
    'docs/README.md links to bar.md, which is missing'
  );
});

test('each page starts with its title from the contents', () => {
  const pages = docs.sections.flatMap((section) => section.pages);

  expect(pages.map(({ source }) => source.split('\n')[0])).toEqual(
    pages.map(({ title }) => `# ${title}`)
  );
});
