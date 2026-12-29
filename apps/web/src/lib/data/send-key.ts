import { notify } from '@/lib/feel/notify';
import { queryOptions } from '@tanstack/react-query';

import { call, client } from './client';
import { useRefreshMutation } from './mutations';

const { key } = client.send;

export const sendKeyQueryOptions = queryOptions({
  queryKey: ['send-key'],
  queryFn: ({ signal }) => call(key.$get(undefined, { init: { signal } })),
});

const { queryKey } = sendKeyQueryOptions;

export function useCreateSendKey() {
  return useRefreshMutation(() => call(key.$post()), {
    onSuccess: async ({ key: created }, queryClient) => {
      await queryClient.cancelQueries({ exact: true, queryKey });
      queryClient.setQueryData(queryKey, { key: created });
    },
  });
}

export function useRemoveSendKey() {
  return useRefreshMutation(() => call(key.$delete()), {
    onSuccess: () => notify('Key removed.'),
    set: queryKey,
  });
}
