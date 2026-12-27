import type { TweakValues } from '@lab/server/app-kit';
import { ARTIFACT_ID_CHARACTERS } from '@lab/server/lengths';
import { queryOptions, skipToken, useQuery } from '@tanstack/react-query';
import { notFound } from '@tanstack/react-router';
import type { InferResponseType } from 'hono/client';
import { useSyncExternalStore } from 'react';
import { z } from 'zod';

import { call, callIfFound, client } from './client';
import { conversationsQueryKey } from './conversations';
import { libraryQueryKey } from './library';
import { useRefreshMutation } from './mutations';
import { projectsQueryOptions } from './projects';
import { undoToast } from './undo';

type Method = (args: unknown, active: boolean) => Promise<unknown>;

function method<T>(
  schema: z.ZodType<T>,
  run: (args: T, active: boolean) => Promise<unknown>
): Method {
  return async (args, active) => run(schema.parse(args), active);
}

const keyed = z.object({ key: z.string() });

export const artifactIds = new RegExp(`^${ARTIFACT_ID_CHARACTERS}+$`);

export function artifactIdParam(value: string) {
  if (!artifactIds.test(value)) {
    throw notFound();
  }

  return value;
}

export function appSeed(conversationId: number, artifactId: string) {
  return `app:${conversationId}:${artifactId}` as const;
}

type Activity = { asking: number; saved: number };

const idle: Activity = { asking: 0, saved: 0 };

const activities = new Map<string, Activity>();

const watchers = new Set<() => void>();

function report(key: string, change: (activity: Activity) => Activity) {
  activities.set(key, change(activities.get(key) ?? idle));

  for (const watcher of watchers) {
    watcher();
  }
}

function watch(watcher: () => void) {
  watchers.add(watcher);

  return () => {
    watchers.delete(watcher);
  };
}

export function useArtifactActivity(
  conversationId: number | undefined,
  artifactId: string
) {
  const key =
    conversationId === undefined ? '' : appSeed(conversationId, artifactId);

  return useSyncExternalStore(watch, () => activities.get(key) ?? idle);
}

export function previewCalls(calls: ReturnType<typeof artifactCalls>) {
  return async (name: string, args: unknown, active: boolean) =>
    name === 'store.get' ? calls(name, args, active) : undefined;
}

export function artifactCalls(
  conversationId: number,
  artifactId: string,
  reader = false
) {
  const param = { artifactId, id: String(conversationId) };

  const artifact = client.conversations[':id'].artifacts[':artifactId'];

  const seed = appSeed(conversationId, artifactId);

  let saving = Promise.resolve<unknown>(undefined);

  const inOrder = (run: () => Promise<unknown>) => {
    const next = saving.then(run);

    saving = next.catch(() => undefined);

    return next;
  };

  const write = async (run: () => Promise<unknown>) => {
    const result = await inOrder(run);

    report(seed, (activity) => ({ ...activity, saved: activity.saved + 1 }));

    return result;
  };

  const methods = new Map<string, Method>([
    [
      'ask',
      method(z.object({ prompt: z.string() }), async ({ prompt }, active) => {
        if (reader) {
          throw new Error(
            'Only the person who started this chat can ask Lab here.'
          );
        }

        if (!active) {
          throw new Error('lab.ask needs a click or key press in the app.');
        }

        report(seed, (activity) => ({
          ...activity,
          asking: activity.asking + 1,
        }));

        try {
          return (await call(artifact.ask.$post({ json: { prompt }, param })))
            .text;
        } finally {
          report(seed, (activity) => ({
            ...activity,
            asking: activity.asking - 1,
          }));
        }
      }),
    ],
    [
      'store.delete',
      method(keyed, ({ key }) =>
        write(() => call(artifact.state.$delete({ param, query: { key } })))
      ),
    ],
    [
      'store.get',
      method(keyed, ({ key }) =>
        inOrder(
          async () =>
            (await call(artifact.state.$get({ param, query: { key } }))).value
        )
      ),
    ],
    [
      'store.set',
      method(keyed.extend({ value: z.string() }), ({ key, value }) =>
        write(() =>
          call(artifact.state.$put({ json: { value }, param, query: { key } }))
        )
      ),
    ],
  ]);

  return async (name: string, args: unknown, active: boolean) => {
    const run = methods.get(name);

    if (!run) {
      throw new Error(`lab.${name} isn’t available.`);
    }

    return run(args, active);
  };
}

export type PinnedApp = InferResponseType<
  typeof client.conversations.pins.$get,
  200
>['pins'][number];

export const pinsQueryOptions = queryOptions({
  queryKey: [...conversationsQueryKey, 'pins'],
  queryFn: ({ signal }) =>
    call(client.conversations.pins.$get(undefined, { init: { signal } })),
});

export function usePins(projectId: number | null) {
  return useQuery({
    ...pinsQueryOptions,
    select: ({ pins }) => pins.filter((pin) => pin.projectId === projectId),
  });
}

export function usePin(conversationId: number, artifactId: string) {
  return useQuery({
    ...pinsQueryOptions,
    select: ({ pins }) =>
      pins.find(
        (pin) =>
          pin.conversationId === conversationId && pin.artifactId === artifactId
      ),
  });
}

export function usePinUpdate(conversationId: number, artifactId: string) {
  const param = { artifactId, id: String(conversationId) };

  const { pin } = client.conversations[':id'].artifacts[':artifactId'];

  const options = { invalidate: [pinsQueryOptions.queryKey] };

  return {
    see: useRefreshMutation(() => call(pin.seen.$post({ param })), options),
  };
}

export function useMoveApp(conversationId: number, artifactId: string) {
  const param = { artifactId, id: String(conversationId) };

  const { pin } = client.conversations[':id'].artifacts[':artifactId'];

  const move = useRefreshMutation(
    async ({ to }: { from: number | null; to: number | null }) => {
      if (to === null) {
        await call(pin.$delete({ param }));
        return;
      }

      await call(pin.$put({ json: { projectId: to }, param }));
    },
    {
      invalidate: [pinsQueryOptions.queryKey],
      onSuccess: (_, queryClient, { from, to }) => {
        const name = queryClient
          .getQueryData(projectsQueryOptions.queryKey)
          ?.projects.find((project) => project.id === to)?.name;

        undoToast(name ? `Moved to ${name}.` : 'Removed from project.', () =>
          move.mutate({ from: to, to: from })
        );
      },
    }
  );

  return move;
}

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
    retry: false,
  });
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
    {
      inlineError: true,
      invalidate: [conversationsQueryKey, libraryQueryKey],
    }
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
