import { onActivity } from '@/lib/activity';
import { queryOptions, useQuery } from '@tanstack/react-query';
import { useCallback, useEffect } from 'react';

import { call, client } from './client';

export type Presence = 'away' | 'offline' | 'online';

const BEAT_MS = 30_000;

export const IDLE_MS = 300_000;

const last = { used: Date.now() };

function active() {
  return !document.hidden && Date.now() - last.used < IDLE_MS;
}

const presenceQueryOptions = queryOptions({
  queryKey: ['presence'],
  queryFn: ({ signal }) =>
    call(
      client.presence.$post(
        { json: { active: active() } },
        { init: { signal } }
      )
    ),
});

export function usePresence() {
  const { data, isError } = useQuery({
    ...presenceQueryOptions,
    enabled: false,
  });

  const people = isError ? undefined : data?.people;

  return useCallback(
    (id: string): Presence | undefined => people && (people[id] ?? 'offline'),
    [people]
  );
}

export function PresenceBeat() {
  const { refetch } = useQuery({
    ...presenceQueryOptions,
    refetchInterval: BEAT_MS,
    refetchIntervalInBackground: true,
    refetchOnWindowFocus: false,
  });

  useEffect(() => {
    const onUse = () => {
      const back = !active();

      last.used = Date.now();

      if (back) {
        void refetch();
      }
    };

    const onVisible = () => {
      if (!document.hidden) {
        last.used = 0;
        onUse();
      }
    };

    const stop = onActivity(onUse);

    document.addEventListener('visibilitychange', onVisible);

    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refetch]);

  return null;
}
