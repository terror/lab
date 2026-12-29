import type { SavedToolChoice } from '@lab/protocol/connectors';
import { expect, test } from 'bun:test';

import { toolChoice } from './connector';

function choice(
  readOnly: boolean,
  choices: Record<string, SavedToolChoice> = {}
) {
  return toolChoice(
    { choices, trustReadOnly: true },
    { name: 'foo', readOnly }
  );
}

test('a tool allowed for reading asks again once it may make changes', () => {
  expect([
    choice(true),
    choice(false),
    choice(true, { foo: 'allowReads' }),
    choice(false, { foo: 'allowReads' }),
    choice(false, { foo: 'allow' }),
    choice(true, { foo: 'off' }),
  ]).toEqual(['allow', 'ask', 'allow', 'ask', 'allow', 'off']);
});
