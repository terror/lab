import {
  infiniteQueryOptions,
  queryOptions,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import type { InferRequestType, InferResponseType } from 'hono/client';
import { useEffect, useSyncExternalStore } from 'react';

import { call, client } from './client';
import { chatKeys } from './conversations';
import { useRefreshMutation } from './mutations';

export type ScheduledTask = InferResponseType<
  typeof client.schedules.$get,
  200
>['tasks'][number];

export const schedulesQueryOptions = queryOptions({
  queryKey: ['schedules'],
  queryFn: ({ signal }) =>
    call(client.schedules.$get(undefined, { init: { signal } })),
});

export type TaskRun = InferResponseType<
  (typeof client.schedules)[':id']['runs']['$get'],
  200
>['runs'][number];

export function taskRunsQueryOptions(id: number) {
  return infiniteQueryOptions({
    queryKey: [...schedulesQueryOptions.queryKey, id, 'runs'],
    queryFn: ({ pageParam, signal }) =>
      call(
        client.schedules[':id'].runs.$get(
          { param: { id: String(id) }, query: { before: pageParam } },
          { init: { signal } }
        )
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: ({ next }) => (next === null ? undefined : String(next)),
    refetchInterval: ({ state }) =>
      state.data?.pages[0]?.runs[0]?.status === 'running' ? 2_000 : 30_000,
    select: ({ pages }) => pages.flatMap(({ runs }) => runs),
  });
}

function subscribeReturn(listener: () => void) {
  document.addEventListener('visibilitychange', listener);
  window.addEventListener('focus', listener);

  return () => {
    document.removeEventListener('visibilitychange', listener);
    window.removeEventListener('focus', listener);
  };
}

export function currentTimezone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

export function useTimezoneReport() {
  const timezone = useSyncExternalStore(subscribeReturn, currentTimezone);

  const { mutate } = useMutation({
    meta: { background: true },
    mutationFn: (zone: string) =>
      call(client.schedules.timezone.$put({ json: { timezone: zone } })),
    retry: 3,
    scope: { id: 'timezone' },
  });

  useEffect(() => mutate(timezone), [mutate, timezone]);
}

export function useScheduleAction<T, R>(
  mutationFn: (value: T) => Promise<R>,
  onSuccess?: (result: R) => Promise<void>
) {
  return useRefreshMutation(mutationFn, {
    invalidate: [schedulesQueryOptions.queryKey],
    onSuccess,
  });
}

export function changeTask({
  id,
  ...change
}: InferRequestType<(typeof client.schedules)[':id']['$patch']>['json'] & {
  id: number;
}) {
  return call(
    client.schedules[':id'].$patch({
      json: change,
      param: { id: String(id) },
    })
  );
}

function runTask(id: number) {
  return call(client.schedules[':id'].run.$post({ param: { id: String(id) } }));
}

export function useRunTask(
  onSuccess?: (result: Awaited<ReturnType<typeof runTask>>) => Promise<void>
) {
  const queryClient = useQueryClient();

  return useScheduleAction(runTask, async (result) => {
    await queryClient.invalidateQueries({ queryKey: chatKeys.all });
    await onSuccess?.(result);
  });
}

export function deleteTask(id: number) {
  return call(client.schedules[':id'].$delete({ param: { id: String(id) } }));
}
