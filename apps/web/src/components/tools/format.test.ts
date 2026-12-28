import { expect, test } from 'vitest';

import { failedTitle } from './format';

test('a failed tool says what it couldn’t do', () => {
  expect([
    failedTitle('Running foo'),
    failedTitle('Searching the web for “foo”'),
    failedTitle('Looking through your chats'),
    failedTitle('Foo bar'),
  ]).toEqual([
    'Couldn’t run foo',
    'Couldn’t search the web for “foo”',
    'Couldn’t look through your chats',
    'Foo bar failed',
  ]);
});
