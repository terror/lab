import { queryOptions, useQuery } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';

import { artifactApi } from './artifact-api';
import { appSeed } from './artifact-ids';
import { call, client } from './client';
import { chatKeys } from './conversations';
import { useOptimisticMutation, useRefreshMutation } from './mutations';

export type HomeApp = InferResponseType<
  typeof client.conversations.home.$get,
  200
>['apps'][number];

type Screen = keyof HomeApp['spots'];

export type HomeSpot = NonNullable<HomeApp['spots'][Screen]>;

type Arrangement = {
  apps: readonly { app: HomeApp; spot: HomeSpot }[];
  screen: Screen;
};

const homeAppsQueryOptions = queryOptions({
  queryKey: [...chatKeys.lists, 'home'],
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
  return useOptimisticMutation({
    mutationFn: ({ apps, screen }: Arrangement) =>
      call(
        client.conversations.home.$patch({
          json: {
            apps: apps.map(({ app: { artifactId, conversationId }, spot }) => ({
              artifactId,
              conversationId,
              spot,
            })),
            screen,
          },
        })
      ),
    queryKey: homeAppsQueryOptions.queryKey,
    scope: 'home',
    update: (current, { apps, screen }) => {
      const moved = new Map(apps.map(({ app, spot }) => [homeKey(app), spot]));

      return (
        current && {
          apps: current.apps.map((app) => ({
            ...app,
            spots: {
              ...app.spots,
              [screen]: moved.get(homeKey(app)) ?? app.spots[screen],
            },
          })),
        }
      );
    },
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
  const { param, route } = artifactApi(conversationId, artifactId);

  return useRefreshMutation(
    (added: boolean) =>
      call(added ? route.home.$put({ param }) : route.home.$delete({ param })),
    { invalidate: [homeAppsQueryOptions.queryKey] }
  );
}
