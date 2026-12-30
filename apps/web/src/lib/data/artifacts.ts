import type { TweakValues } from '@lab/app-kit/tweaks';
import { type QueryClient, skipToken, useQuery } from '@tanstack/react-query';

import { call, callIfFound, client } from './client';
import { conversationsQueryKey } from './conversations';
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
        : ({ signal }) =>
            callIfFound(
              client.conversations[':id'].artifacts[':artifactId'].$get(
                { param: { artifactId, id: String(conversationId) } },
                { init: { signal } }
              )
            ),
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
  await call(
    client.conversations[':id'].artifacts[':artifactId'].trial.$post({
      json: { ...json, errors: [...json.errors] },
      param: { artifactId, id: String(conversationId) },
    })
  ).catch(() => undefined);
}

function artifactKey(
  conversationId: number | undefined,
  artifactId: string | undefined
) {
  return [...conversationsQueryKey, conversationId, 'artifacts', artifactId];
}

export function useArtifactVersions(
  conversationId: number,
  artifactId: string,
  enabled: boolean
) {
  return useQuery({
    enabled,
    queryKey: [...artifactKey(conversationId, artifactId), 'versions'],
    queryFn: async ({ signal }) =>
      (
        await call(
          client.conversations[':id'].artifacts[':artifactId'].versions.$get(
            { param: { artifactId, id: String(conversationId) } },
            { init: { signal } }
          )
        )
      ).versions,
  });
}

export function useArtifactVersion(
  conversationId: number,
  artifactId: string,
  version: number | undefined
) {
  return useQuery({
    queryKey: [...artifactKey(conversationId, artifactId), 'versions', version],
    queryFn:
      version === undefined
        ? skipToken
        : ({ signal }) =>
            call(
              client.conversations[':id'].artifacts[':artifactId'].versions[
                ':version'
              ].$get(
                {
                  param: {
                    artifactId,
                    id: String(conversationId),
                    version: String(version),
                  },
                },
                { init: { signal } }
              )
            ),
    staleTime: Infinity,
  });
}

export function useRestoreVersion(conversationId: number, artifactId: string) {
  return useRefreshMutation(
    (version: number) =>
      call(
        client.conversations[':id'].artifacts[':artifactId'].versions[
          ':version'
        ].restore.$post({
          param: {
            artifactId,
            id: String(conversationId),
            version: String(version),
          },
        })
      ),
    { invalidate: [conversationsQueryKey, libraryQueryKey] }
  );
}

export function useRenameArtifact(conversationId: number, artifactId: string) {
  return useRefreshMutation(
    (title: string) =>
      call(
        client.conversations[':id'].artifacts[':artifactId'].$patch({
          json: { title },
          param: { artifactId, id: String(conversationId) },
        })
      ),
    { invalidate: [conversationsQueryKey, libraryQueryKey] }
  );
}

export function useSaveTweaks(conversationId: number, artifactId: string) {
  return useRefreshMutation(
    (tweaks: TweakValues) =>
      call(
        client.conversations[':id'].artifacts[':artifactId'].$patch({
          json: { tweaks },
          param: { artifactId, id: String(conversationId) },
        })
      ),
    { invalidate: [conversationsQueryKey, libraryQueryKey] }
  );
}

export function useCopyArtifact(conversationId: number, artifactId: string) {
  return useRefreshMutation(
    () =>
      call(
        client.conversations[':id'].artifacts[':artifactId'].copy.$post({
          param: { artifactId, id: String(conversationId) },
        })
      ),
    { invalidate: [conversationsQueryKey, libraryQueryKey] }
  );
}

export function useAppPeople(conversationId: number, artifactId: string) {
  return useQuery({
    gcTime: 0,
    queryKey: [...artifactKey(conversationId, artifactId), 'people'],
    queryFn: ({ signal }) =>
      call(
        client.conversations[':id'].artifacts[':artifactId'].people.$get(
          { param: { artifactId, id: String(conversationId) } },
          { init: { signal } }
        )
      ),
  });
}

export function useAppPeopleUpdate(conversationId: number, artifactId: string) {
  return useRefreshMutation(
    (people: string[]) =>
      call(
        client.conversations[':id'].artifacts[':artifactId'].people.$put({
          json: { people },
          param: { artifactId, id: String(conversationId) },
        })
      ),
    { invalidate: [artifactKey(conversationId, artifactId)] }
  );
}

export function useAppSources(conversationId: number, artifactId: string) {
  return useQuery({
    queryKey: [...artifactKey(conversationId, artifactId), 'sources'],
    queryFn: async ({ signal }) =>
      (
        await call(
          client.conversations[':id'].artifacts[':artifactId'].sources.$get(
            { param: { artifactId, id: String(conversationId) } },
            { init: { signal } }
          )
        )
      ).sources,
  });
}

export function useRemoveAppSource(conversationId: number, artifactId: string) {
  return useRefreshMutation(
    (name: string) =>
      call(
        client.conversations[':id'].artifacts[':artifactId'].sources[
          ':name'
        ].$delete({ param: { artifactId, id: String(conversationId), name } })
      ),
    { invalidate: [[...artifactKey(conversationId, artifactId), 'sources']] }
  );
}

export function useDeleteApp(
  conversationId: number,
  artifactId: string,
  onSuccess: () => Promise<void>
) {
  return useRefreshMutation(
    () =>
      call(
        client.conversations[':id'].artifacts[':artifactId'].$delete({
          param: { artifactId, id: String(conversationId) },
        })
      ),
    { invalidate: [conversationsQueryKey, libraryQueryKey], onSuccess }
  );
}

export function useLeaveApp(
  conversationId: number,
  artifactId: string,
  onSuccess: () => Promise<void>
) {
  return useRefreshMutation(
    () =>
      call(
        client.conversations[':id'].artifacts[':artifactId'].leave.$post({
          param: { artifactId, id: String(conversationId) },
        })
      ),
    { invalidate: [conversationsQueryKey, libraryQueryKey], onSuccess }
  );
}
