import type { InferResponseType } from 'hono/client';

import { call, client } from './client';
import { useRefreshMutation } from './mutations';

export type LocalTrial = InferResponseType<
  typeof client.providers.local.try.$post,
  200
>;

export function useTryLocal() {
  return useRefreshMutation(
    (id: string) => call(client.providers.local.try.$post({ json: { id } })),
    {}
  );
}
