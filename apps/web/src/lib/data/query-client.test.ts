import { renderHookWithQuery, stubFetch } from '@/test/helpers';
import { useQuery } from '@tanstack/react-query';
import { expect, test } from 'vitest';

import { call, client } from './client';
import { libraryTextQueryOptions } from './library';

function useSettings() {
  return useQuery({
    queryFn: () => call(client.preferences.$get()),
    queryKey: ['foo'],
    retryDelay: 0,
  });
}

function useLibraryText() {
  return useQuery({ ...libraryTextQueryOptions(1), retryDelay: 0 });
}

async function attempts(status: number, load: () => { isError: boolean }) {
  const fetch = stubFetch(() => new Response(null, { status }));

  fetch.mockClear();

  const { result } = await renderHookWithQuery(load);

  await expect.poll(() => result.current.isError).toBe(true);

  return fetch.mock.calls.length;
}

test('a request is only tried again when that could help', async () => {
  expect([
    await attempts(403, useSettings),
    await attempts(429, useSettings),
    await attempts(500, useSettings),
  ]).toEqual([1, 4, 4]);
});

test('a file that is gone is only asked for once', async () => {
  expect([
    await attempts(404, useLibraryText),
    await attempts(500, useLibraryText),
  ]).toEqual([1, 4]);
});
