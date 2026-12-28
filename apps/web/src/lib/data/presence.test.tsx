import { hide, renderWithQuery, sent, stubFetch } from '@/test/helpers';
import { expect, test, vi } from 'vitest';

import { IDLE_MS, PresenceBeat } from './presence';

test('Lab says it’s in use until it’s hidden or left alone, and again on return', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });

  const fetch = stubFetch(() => Response.json({ people: {} }));

  const { client } = await renderWithQuery(<PresenceBeat />);

  const beats = () => sent(fetch, 'POST').map(([, , body]) => body);

  const steps = [
    () => hide(true),
    () => void client.refetchQueries(),
    () => hide(false),
    () => vi.setSystemTime(Date.now() + IDLE_MS),
    () => void client.refetchQueries(),
    () => window.dispatchEvent(new Event('pointermove')),
  ];

  try {
    await expect.poll(() => client.isFetching()).toBe(0);

    for (const step of steps) {
      step();
      await expect.poll(() => client.isFetching()).toBe(0);
    }
  } finally {
    vi.useRealTimers();
    Reflect.deleteProperty(document, 'hidden');
  }

  expect(beats()).toEqual(
    [true, false, true, false, true].map((active) => JSON.stringify({ active }))
  );
});
