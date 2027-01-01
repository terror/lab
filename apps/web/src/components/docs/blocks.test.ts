import { expect, test } from 'vitest';

import { blocksOf, sectionsOf } from './blocks';
import { docs } from './pages';
import { pictures } from './pictures/pictures';

test('marks turn parts of a page into choices, folds and pictures', () => {
  const page = [
    '# Foo',
    '<!-- picture bar -->',
    'instead',
    '<!-- end -->',
    'after',
    '<!-- choose -->',
    '### One',
    'first',
    '### Two',
    'second',
    '## Next',
    '<!-- picture baz -->',
    'kept',
    '<!-- fold -->',
    '### More',
    'folded',
    '### Shown',
  ].join('\n');

  expect(
    blocksOf(page).map((block) =>
      block.kind === 'choice'
        ? block
        : { ...block, source: block.source.trim() }
    )
  ).toEqual([
    { kind: 'text', source: '# Foo' },
    { kind: 'picture', name: 'bar', source: 'instead' },
    { kind: 'text', source: 'after' },
    {
      kind: 'choice',
      options: [
        { name: 'One', source: '\nfirst\n' },
        { name: 'Two', source: '\nsecond\n' },
      ],
    },
    { kind: 'text', source: '## Next' },
    { kind: 'picture', name: 'baz', source: '' },
    { kind: 'text', source: 'kept' },
    { kind: 'fold', name: 'More', source: 'folded' },
    { kind: 'text', source: '### Shown' },
  ]);
});

test('sections lose their number', () => {
  expect(sectionsOf('# Foo\n## 1. Bar baz\n### Bob\n## Qux')).toEqual([
    { anchor: 'bar-baz', title: 'Bar baz' },
    { anchor: 'qux', title: 'Qux' },
  ]);
});

test('every picture the pages ask for exists', () => {
  const asked = docs.sections
    .flatMap(({ pages }) => pages)
    .flatMap(({ source }) => blocksOf(source))
    .flatMap((block) => (block.kind === 'picture' ? [block.name] : []));

  expect(new Set(asked)).toEqual(new Set(Object.keys(pictures)));
});
