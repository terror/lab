import { queryOptions } from '@tanstack/react-query';

import { call, client } from './client';

function fetchVersion({ signal }: { signal: AbortSignal }) {
  return call(client.version.$get(undefined, { init: { signal } }));
}

export const loadedVersionQueryOptions = queryOptions({
  queryKey: ['version', 'loaded'],
  queryFn: fetchVersion,
  staleTime: Infinity,
});

export const latestVersionQueryOptions = queryOptions({
  queryKey: ['version', 'latest'],
  queryFn: fetchVersion,
  refetchInterval: 60_000,
  refetchOnWindowFocus: true,
  staleTime: 0,
});

export function changelogQueryOptions(since?: string) {
  return queryOptions({
    queryKey: ['changelog', since],
    queryFn: ({ signal }) =>
      call(client.changelog.$get({ query: { since } }, { init: { signal } })),
    staleTime: Infinity,
  });
}
