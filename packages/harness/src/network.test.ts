import { expect, test } from 'bun:test';

import { networkOf } from './network';

test('internet access saved before Lab asked goes back to asking', () => {
  expect(
    [undefined, 'full', 'registries', 'any', 'none'].map(networkOf)
  ).toEqual(['ask', 'ask', 'ask', 'any', 'none']);
});
