import { readStored, writeStored } from '@/lib/storage';
import { renderHookWithQuery } from '@/test/helpers';
import { expect, test, vi } from 'vitest';
import { z } from 'zod';

import { useArrivals } from './library-arrivals';

test('a visit to the Library marks everything before it as seen', async ({
  onTestFinished,
}) => {
  onTestFinished(() => {
    vi.useRealTimers();
  });

  vi.useFakeTimers({ now: new Date('2026-01-02T00:00:00Z'), toFake: ['Date'] });

  writeStored('library-seen', '2026-01-01T00:00:00.000Z');

  await renderHookWithQuery(() => useArrivals([]));

  await expect
    .poll(() => readStored('library-seen', z.string(), ''))
    .toBe('2026-01-02T00:00:00.000Z');
});
