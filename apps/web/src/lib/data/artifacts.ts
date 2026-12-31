import type { TweakValues } from '@lab/app-kit/tweaks';
import { type QueryClient, skipToken, useQuery } from '@tanstack/react-query';

import { artifactApi } from './artifact-api';
import { call, callIfFound } from './client';
import { chatKeys } from './conversations';
import { libraryQueryKey } from './library';
import { useRefreshMutation } from './mutations';

const CHATLESS_APP_MS = 30_000;

export function useArtifact(
  conversationId: number | undefined,
  artifactId: string | undefined
) {
  return useQuery({
    queryKey: artifactKey(conversationId, artifactId),
    queryFn:
      conversationId === undefined || artifactId === undefined
        ? skipToken
        : ({ signal }) => {
            const { param, route } = artifactApi(conversationId, artifactId);

            return callIfFound(route.$get({ param }, { init: { signal } }));
          },
    refetchInterval: ({ state }) =>
      state.data?.chat === false ? CHATLESS_APP_MS : false,
    retry: false,
  });
}

export function refreshArtifact(
  queryClient: QueryClient,
  conversationId: number,
  artifactId: string
) {
  return queryClient.invalidateQueries({
    exact: true,
    queryKey: artifactKey(conversationId, artifactId),
  });
}

export async function reportTrial(
  conversationId: number,
  artifactId: string,
  json: {
    blank: boolean;
    errors: readonly string[];
    tested?: boolean;
    version: number;
  }
) {
  const { param, route } = artifactApi(conversationId, artifactId);

  await call(
    route.trial.$post({ json: { ...json, errors: [...json.errors] }, param })
  ).catch(() => undefined);
}

function artifactKey(
  conversationId: number | undefined,
  artifactId: string | undefined
) {
  return [...chatKeys.artifacts, conversationId, artifactId];
}

function useArtifactMutation<T = void, R = unknown>(
  mutationFn: (value: T) => Promise<R>,
  onSuccess?: () => Promise<void>
) {
  return useRefreshMutation(mutationFn, {
    invalidate: [chatKeys.all, libraryQueryKey],
    onSuccess,
  });
}

export function useArtifactVersions(
  conversationId: number,
  artifactId: string,
  enabled: boolean
) {
  const { param, route } = artifactApi(conversationId, artifactId);

  return useQuery({
    enabled,
    queryKey: [...artifactKey(conversationId, artifactId), 'versions'],
    queryFn: async ({ signal }) =>
      (await call(route.versions.$get({ param }, { init: { signal } })))
        .versions,
  });
}

export function useArtifactVersion(
  conversationId: number,
  artifactId: string,
  version: number | undefined
) {
  const { param, route } = artifactApi(conversationId, artifactId);

  return useQuery({
    queryKey: [...artifactKey(conversationId, artifactId), 'versions', version],
    queryFn:
      version === undefined
        ? skipToken
        : ({ signal }) =>
            call(
              route.versions[':version'].$get(
                { param: { ...param, version: String(version) } },
                { init: { signal } }
              )
            ),
    staleTime: Infinity,
  });
}

export function useRestoreVersion(conversationId: number, artifactId: string) {
  const { param, route } = artifactApi(conversationId, artifactId);

  return useArtifactMutation((version: number) =>
    call(
      route.versions[':version'].restore.$post({
        param: { ...param, version: String(version) },
      })
    )
  );
}

export function useRenameArtifact(conversationId: number, artifactId: string) {
  const { param, route } = artifactApi(conversationId, artifactId);

  return useArtifactMutation((title: string) =>
    call(route.$patch({ json: { title }, param }))
  );
}

export function useSaveTweaks(conversationId: number, artifactId: string) {
  const { param, route } = artifactApi(conversationId, artifactId);

  return useArtifactMutation((tweaks: TweakValues) =>
    call(route.$patch({ json: { tweaks }, param }))
  );
}

export function useCopyArtifact(conversationId: number, artifactId: string) {
  const { param, route } = artifactApi(conversationId, artifactId);

  return useArtifactMutation(() => call(route.copy.$post({ param })));
}

export function useAppPeople(conversationId: number, artifactId: string) {
  const { param, route } = artifactApi(conversationId, artifactId);

  return useQuery({
    gcTime: 0,
    queryKey: [...artifactKey(conversationId, artifactId), 'people'],
    queryFn: ({ signal }) =>
      call(route.people.$get({ param }, { init: { signal } })),
  });
}

export function useAppPeopleUpdate(conversationId: number, artifactId: string) {
  const { param, route } = artifactApi(conversationId, artifactId);

  return useRefreshMutation(
    (people: string[]) => call(route.people.$put({ json: { people }, param })),
    { invalidate: [artifactKey(conversationId, artifactId)] }
  );
}

export function useAppSources(conversationId: number, artifactId: string) {
  const { param, route } = artifactApi(conversationId, artifactId);

  return useQuery({
    queryKey: [...artifactKey(conversationId, artifactId), 'sources'],
    queryFn: async ({ signal }) =>
      (await call(route.sources.$get({ param }, { init: { signal } }))).sources,
  });
}

export function useRemoveAppSource(conversationId: number, artifactId: string) {
  const { param, route } = artifactApi(conversationId, artifactId);

  return useRefreshMutation(
    (name: string) =>
      call(route.sources[':name'].$delete({ param: { ...param, name } })),
    { invalidate: [[...artifactKey(conversationId, artifactId), 'sources']] }
  );
}

export function useDeleteApp(
  conversationId: number,
  artifactId: string,
  onSuccess: () => Promise<void>
) {
  const { param, route } = artifactApi(conversationId, artifactId);

  return useArtifactMutation(() => call(route.$delete({ param })), onSuccess);
}

export function useLeaveApp(
  conversationId: number,
  artifactId: string,
  onSuccess: () => Promise<void>
) {
  const { param, route } = artifactApi(conversationId, artifactId);

  return useArtifactMutation(
    () => call(route.leave.$post({ param })),
    onSuccess
  );
}
