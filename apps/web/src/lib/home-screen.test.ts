import { expect, test, vi } from 'vitest';

import { inHomeScreenApp } from './home-screen';

test.for([
  [{ maxTouchPoints: 5, standalone: true }, true] as const,
  [{ maxTouchPoints: 0, standalone: true }, false] as const,
  [{ maxTouchPoints: 5 }, false] as const,
])('%o is the home screen app: %s', ([navigator, expected]) => {
  vi.stubGlobal('navigator', navigator);

  expect(inHomeScreenApp()).toBe(expected);
});
