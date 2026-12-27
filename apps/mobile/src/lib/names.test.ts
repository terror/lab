import { expect, test } from 'bun:test';

import { typedName } from './names';

test('typed names are trimmed and kept within the limit', () => {
  expect([typedName(undefined, 3), typedName(' foobar ', 3)]).toEqual([
    undefined,
    'foo',
  ]);
});
