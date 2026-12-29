import { queryOptions } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';

import { call, client } from './client';

const trace = client.conversations[':id'].trace;

const REFRESH_MS = 5_000;

export type Trace = InferResponseType<typeof trace.$get, 200>;

export type TraceStep = Trace['steps'][number];

export function traceQueryOptions(id: number) {
  return queryOptions({
    queryKey: ['trace', id],
    queryFn: ({ signal }) =>
      call(trace.$get({ param: { id: String(id) } }, { init: { signal } })),
    gcTime: 0,
    refetchInterval: ({ state }) => (state.data?.running ? REFRESH_MS : false),
  });
}
