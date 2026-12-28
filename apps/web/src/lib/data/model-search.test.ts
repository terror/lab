import { expect, test } from 'vitest';

import { searchModels } from './model-search';

const models = [
  'Foo 5.5 (batch)',
  'Bar Foo 5.5',
  'Foo 5.5 Pro',
  'Foo 5.5',
  'Baz Foo 5.5',
].map((name) => ({ id: name, name, providerName: 'Qux' }));

function search(text: string) {
  return searchModels(models, text, ({ name }) => name.startsWith('Baz')).map(
    ({ name }) => name
  );
}

test('search ignores punctuation and puts the closest names first', () => {
  expect([search('foo5.5'), search('qux PRO'), search('quux')]).toEqual([
    ['Foo 5.5', 'Baz Foo 5.5', 'Foo 5.5 Pro', 'Bar Foo 5.5', 'Foo 5.5 (batch)'],
    ['Foo 5.5 Pro'],
    [],
  ]);
});
