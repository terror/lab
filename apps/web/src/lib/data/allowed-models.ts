import { queryOptions } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';

import { call, client } from './client';
import { type ModelKey, modelsQueryOptions } from './models';
import { useRefreshMutation } from './mutations';

export const modelChoicesQueryOptions = queryOptions({
  queryKey: [...modelsQueryOptions.queryKey, 'choices'],
  queryFn: ({ signal }) =>
    call(client.workspace.models.$get(undefined, { init: { signal } })),
});

export type ModelChoices = InferResponseType<
  typeof client.workspace.models.$get,
  200
>;

export type OfferedModel = ModelChoices['models'][number];

export function useSetAllowedModels() {
  return useRefreshMutation(
    (allowed: ModelKey[] | null) =>
      call(client.workspace.models.$put({ json: { allowed } })),
    { invalidate: [modelsQueryOptions.queryKey] }
  );
}
