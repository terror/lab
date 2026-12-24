import { queryOptions, useMutation } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';
import { useEffect, useSyncExternalStore } from 'react';

import { call, client } from './client';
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

function subscribeReturn(listener: () => void) {
  document.addEventListener('visibilitychange', listener);
  window.addEventListener('focus', listener);

  return () => {
    document.removeEventListener('visibilitychange', listener);
    window.removeEventListener('focus', listener);
  };
}

function currentTimezone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

export function useTimezoneReport() {
  const timezone = useSyncExternalStore(subscribeReturn, currentTimezone);

  const { mutate } = useMutation({
    meta: { inlineError: true },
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

export function setTaskEnabled({
  enabled,
  id,
}: {
  enabled: boolean;
  id: number;
}) {
  return call(
    client.schedules[':id'].$patch({
      json: { enabled },
      param: { id: String(id) },
    })
  );
}

export function runTask(id: number) {
  return call(client.schedules[':id'].run.$post({ param: { id: String(id) } }));
}

export function deleteTask(id: number) {
  return call(client.schedules[':id'].$delete({ param: { id: String(id) } }));
}
