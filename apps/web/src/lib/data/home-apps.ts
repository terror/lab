import { queryOptions, useQuery } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';

import { call, client } from './client';
import { conversationsQueryKey } from './conversations';
import { useRefreshMutation } from './mutations';

export type HomeApp = InferResponseType<
  typeof client.conversations.home.$get,
  200
>['apps'][number];

const homeAppsQueryOptions = queryOptions({
  queryKey: [...conversationsQueryKey, 'home'],
  queryFn: ({ signal }) =>
    call(client.conversations.home.$get(undefined, { init: { signal } })),
});

export function useHomeApps(enabled: boolean) {
  return useQuery({ ...homeAppsQueryOptions, enabled });
}

export function useAppOnHome(conversationId: number, artifactId: string) {
  return useQuery({
    ...homeAppsQueryOptions,
    select: ({ apps }) =>
      apps.some(
        (app) =>
          app.conversationId === conversationId && app.artifactId === artifactId
      ),
  });
}

export function useHomeUpdate(conversationId: number, artifactId: string) {
  const param = { artifactId, id: String(conversationId) };

  const { home } = client.conversations[':id'].artifacts[':artifactId'];

  return useRefreshMutation(
    (added: boolean) =>
      call(added ? home.$put({ param }) : home.$delete({ param })),
    { invalidate: [homeAppsQueryOptions.queryKey] }
  );
}
