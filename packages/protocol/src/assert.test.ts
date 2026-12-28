import { expect, test } from 'bun:test';

import { assertNever } from './assert';

test('unexpected variants throw without their contents', () => {
  expect(() => assertNever({ kind: 'foo', text: 'bar' } as never)).toThrow(
    new Error('Unexpected variant: {"kind":"foo"}')
  );
});
