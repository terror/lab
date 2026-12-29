import { queryOptions } from '@tanstack/react-query';

import { call, client } from './client';
import { modelsQueryOptions } from './models';
import { useRefreshMutation } from './mutations';

export const imageModelsQueryOptions = queryOptions({
  queryKey: [...modelsQueryOptions.queryKey, 'images'],
  queryFn: ({ signal }) =>
    call(
      client.workspace['image-models'].$get(undefined, { init: { signal } })
    ),
});

export function useSetImageModel() {
  return useRefreshMutation(
    (id: string) =>
      call(client.workspace['image-model'].$put({ json: { id } })),
    { invalidate: [imageModelsQueryOptions.queryKey] }
  );
}
