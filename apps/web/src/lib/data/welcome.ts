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
  step: z.enum(['setup', 'connect', 'invite']).optional().catch(undefined),
});

export const inviterQueryOptions = queryOptions({
  queryKey: ['inviter'],
  queryFn: ({ signal }) =>
    call(client.profile.inviter.$get(undefined, { init: { signal } })),
  staleTime: Infinity,
});

function isUnseen(welcome: Welcome | undefined) {
  return welcome === 'setup' || welcome === 'waiting';
}

export function welcomeStart(admin: boolean) {
  return { step: admin ? ('setup' as const) : undefined };
}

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

  if (!current || !isUnseen(current.welcome)) {
    return;
  }

  queryClient.setQueryData(queryKey, { ...current, welcome: 'seen' });

  await queryClient.cancelQueries({ queryKey });
  await save(queryClient);
}

export function unseenWelcome(queryClient: QueryClient) {
  const left =
    readStored(LEFT, leftSchema, false) ||
    readLastStored(LEFT, leftSchema, false);

  const welcome = queryClient.getQueryData(queryKey)?.welcome;

  return !left && isUnseen(welcome) ? welcome : undefined;
}

function useUnseen() {
  const { data, isPlaceholderData } = useQuery(preferencesQueryOptions);
  const [left] = usePersistentState(LEFT, leftSchema, false);

  const welcome = isPlaceholderData ? undefined : data?.welcome;

  return {
    left,
    seen: data?.welcome === 'seen',
    unseen: isUnseen(welcome) ? welcome : undefined,
  };
}

export function useWelcome(): Welcome {
  const { left, seen, unseen } = useUnseen();

  if (seen || (unseen && left)) {
    return 'seen';
  }

  return unseen ?? 'none';
}

export function useWelcomeSaved() {
  const queryClient = useQueryClient();
  const { left, unseen } = useUnseen();

  const unsaved = unseen !== undefined && left;

  useEffect(() => {
    if (unsaved) {
      void save(queryClient);
    }
  }, [queryClient, unsaved]);
}

export function useWelcomedElsewhere() {
  const { data } = useQuery(preferencesQueryOptions);
  const [left] = usePersistentState(LEFT, leftSchema, false);
  const [waited] = useState(isUnseen(data?.welcome));

  return waited && !left && data?.welcome === 'seen';
}
