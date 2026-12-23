import { expect, test } from 'vitest';

import { newestModels } from './model-families';

function newest(names: string[], owner = '') {
  return newestModels(
    names.map((name) => ({ id: `${owner}${name}`, name }))
  ).map(({ name }) => name);
}

test('only the newest model of each family is kept', () => {
  expect([
    newest(['Foo 5.5', 'Foo 5', 'Bar 5.5']),
    newest(['Foo 5 (latest)', 'Foo 5']),
    newest(['Foo-6 Bar', 'Foo-5 Baz', 'Foo-4 Qux']),
    newest(['Foo Bar', 'Foo 2512']),
    newest(['Foo 2', 'Foo 1'], 'bar/'),
  ]).toEqual([
    ['Foo 5.5', 'Bar 5.5'],
    ['Foo 5 (latest)'],
    ['Foo-6 Bar', 'Foo-5 Baz'],
    ['Foo Bar', 'Foo 2512'],
    ['Foo 2'],
  ]);
});
