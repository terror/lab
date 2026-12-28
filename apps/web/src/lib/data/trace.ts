import { queryOptions } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';

import { call, client } from './client';

const trace = client.conversations[':id'].trace;

export type TraceStep = InferResponseType<
  typeof trace.$get,
  200
>['steps'][number];

export function traceQueryOptions(id: number) {
  return queryOptions({
    queryKey: ['trace', id],
    queryFn: ({ signal }) =>
      call(trace.$get({ param: { id: String(id) } }, { init: { signal } })),
    gcTime: 0,
  });
}
