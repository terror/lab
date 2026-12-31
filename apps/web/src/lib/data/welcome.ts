import {
  readLastStored,
  readStored,
  keepStored,
  usePersistentState,
} from '@/lib/storage';
import type { Welcome } from '@lab/protocol/preferences';
import {
  type QueryClient,
  queryOptions,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { z } from 'zod';

import { call, client } from './client';
import { preferencesQueryOptions } from './preferences';

const LEFT = 'welcome-left';

const leftSchema = z.boolean();

const { queryKey } = preferencesQueryOptions;

export const welcomeSearchSchema = z.object({
  error: z.string().optional().catch(undefined),
  step: z.literal('connect').optional().catch(undefined),
});

export const inviterQueryOptions = queryOptions({
  queryKey: ['inviter'],
  queryFn: ({ signal }) =>
    call(client.profile.inviter.$get(undefined, { init: { signal } })),
  staleTime: Infinity,
});

async function save(queryClient: QueryClient) {
  const change = { json: { welcome: 'seen' as const } };

  const saved = await call(
    client.preferences.$patch(change, { init: { keepalive: true } })
  ).catch(() => undefined);

  if (saved) {
    queryClient.setQueryData(
      queryKey,
      (current) => current && { ...current, welcome: saved.preferences.welcome }
    );
  }
}

export async function leaveWelcome(queryClient: QueryClient) {
  keepStored(LEFT, true);

  const current = queryClient.getQueryData(queryKey);

  if (current?.welcome !== 'waiting') {
    return;
  }

  queryClient.setQueryData(queryKey, { ...current, welcome: 'seen' });

  await queryClient.cancelQueries({ queryKey });
  await save(queryClient);
}

export function welcomeWaits(queryClient: QueryClient) {
  const left =
    readStored(LEFT, leftSchema, false) ||
    readLastStored(LEFT, leftSchema, false);

  return !left && queryClient.getQueryData(queryKey)?.welcome === 'waiting';
}

function useWaiting() {
  const { data, isPlaceholderData } = useQuery(preferencesQueryOptions);
  const [left] = usePersistentState(LEFT, leftSchema, false);

  const waiting = data?.welcome === 'waiting' && !isPlaceholderData;

  return { left, seen: data?.welcome === 'seen', waiting };
}

export function useWelcome(): Welcome {
  const { left, seen, waiting } = useWaiting();

  if (seen || (waiting && left)) {
    return 'seen';
  }

  return waiting ? 'waiting' : 'none';
}

export function useWelcomeSaved() {
  const queryClient = useQueryClient();
  const { left, waiting } = useWaiting();

  const unsaved = waiting && left;

  useEffect(() => {
    if (unsaved) {
      void save(queryClient);
    }
  }, [queryClient, unsaved]);
}

export function useWelcomedElsewhere() {
  const { data } = useQuery(preferencesQueryOptions);
  const [left] = usePersistentState(LEFT, leftSchema, false);
  const [waited] = useState(data?.welcome === 'waiting');

  return waited && !left && data?.welcome === 'seen';
}
