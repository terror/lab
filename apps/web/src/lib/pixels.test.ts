import { expect, test } from 'vitest';

import { tracePixels } from './pixels';

test('a run of one ink becomes one rectangle at its place and size', () => {
  expect(tracePixels(['.aa.b', 'a....'], 'a', { cell: 2, x: 10, y: 20 })).toBe(
    'M12 20h4v2h-4zM10 22h2v2h-2z'
  );
});
