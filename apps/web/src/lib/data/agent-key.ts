import { queryOptions } from '@tanstack/react-query';

import { call, client } from './client';
import { useRefreshMutation } from './mutations';

const { key } = client.mcp;

export const agentKeyQueryOptions = queryOptions({
  queryKey: ['agent-key'],
  queryFn: ({ signal }) => call(key.$get(undefined, { init: { signal } })),
});

export function useCreateAgentKey() {
  return useRefreshMutation(() => call(key.$post()), {
    invalidate: [agentKeyQueryOptions.queryKey],
  });
}

export function useDeleteAgentKey(onSuccess: () => void) {
  return useRefreshMutation(() => call(key.$delete()), {
    invalidate: [agentKeyQueryOptions.queryKey],
    onSuccess,
  });
}
