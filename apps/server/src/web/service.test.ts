import { expect, test } from 'bun:test';

import { searchProviders } from './service';

test('your own search server comes first and free searches last', () => {
  expect(searchProviders.map(({ id }) => id)).toEqual([
    'searxng',
    'exa',
    'exa-free',
  ]);
});
