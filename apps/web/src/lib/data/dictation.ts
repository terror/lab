import { queryOptions } from '@tanstack/react-query';

import { call, client } from './client';

export const dictationQueryOptions = queryOptions({
  queryKey: ['dictation'],
  queryFn: ({ signal }) =>
    call(client.dictation.$get(undefined, { init: { signal } })),
  staleTime: Infinity,
});
