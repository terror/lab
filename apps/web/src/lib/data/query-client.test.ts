import { renderHookWithQuery, stubFetch } from '@/test/helpers';
import { useQuery } from '@tanstack/react-query';
import { expect, test } from 'vitest';

import { call, client } from './client';

async function attempts(status: number) {
  const fetch = stubFetch(() => new Response(null, { status }));

  fetch.mockClear();

  const { result } = await renderHookWithQuery(() =>
    useQuery({
      queryFn: () => call(client.preferences.$get()),
      queryKey: ['foo'],
      retryDelay: 0,
    })
  );

  await expect.poll(() => result.current.isError).toBe(true);

  return fetch.mock.calls.length;
}

test('a request is only tried again when that could help', async () => {
  expect([
    await attempts(403),
    await attempts(429),
    await attempts(500),
  ]).toEqual([1, 4, 4]);
});
