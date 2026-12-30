import { call, client } from './client';
import { useRefreshMutation } from './mutations';

export function useTryLocal() {
  return useRefreshMutation(
    (id: string) => call(client.providers.local.try.$post({ json: { id } })),
    {}
  );
}
