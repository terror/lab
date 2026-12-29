import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';

import { appSeed } from './artifact-ids';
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

export function homeKey({ artifactId, conversationId }: HomeApp) {
  return appSeed(conversationId, artifactId);
}

export function useArrangeHome() {
  const queryClient = useQueryClient();

  const { queryKey } = homeAppsQueryOptions;

  const mutationKey = [...queryKey, 'arrange'];

  return useMutation({
    mutationFn: (apps: HomeApp[]) =>
      call(
        client.conversations.home.$patch({
          json: {
            apps: apps.flatMap(({ artifactId, conversationId, place }) =>
              place ? [{ artifactId, conversationId, place }] : []
            ),
          },
        })
      ),
    mutationKey,
    onMutate: async (apps) => {
      const moved = new Map(apps.map((app) => [homeKey(app), app.place]));

      queryClient.setQueryData(queryKey, (current) =>
        current
          ? {
              apps: current.apps.map((app) => ({
                ...app,
                place: moved.get(homeKey(app)) ?? app.place,
              })),
            }
          : current
      );

      await queryClient.cancelQueries({ queryKey });
    },
    onSettled: () =>
      queryClient.isMutating({ mutationKey }) === 1
        ? queryClient.invalidateQueries({ queryKey })
        : undefined,
    scope: { id: 'home' },
  });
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
