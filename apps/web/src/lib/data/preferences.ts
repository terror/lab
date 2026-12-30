import { desktop } from '@/lib/native';
import { currentShortcuts } from '@/lib/shortcuts';
import { keepStored, readLastStored, readStored } from '@/lib/storage';
import { defaultPreferences } from '@lab/protocol/preferences';
import { preferencesSchema } from '@lab/protocol/schemas';
import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useEffect } from 'react';
import type { z } from 'zod';

import { call, client } from './client';

export type Preferences = z.infer<typeof preferencesSchema>;

const CACHE = 'preferences';

const cachedSchema = preferencesSchema.partial();

export const preferencesQueryOptions = queryOptions({
  queryKey: ['preferences'],
  queryFn: async ({ signal }) =>
    (await call(client.preferences.$get(undefined, { init: { signal } })))
      .preferences,
  placeholderData: () => ({
    ...defaultPreferences,
    ...readStored(CACHE, cachedSchema, {}),
  }),
  staleTime: Infinity,
});

export function lastPreferences() {
  return { ...defaultPreferences, ...readLastStored(CACHE, cachedSchema, {}) };
}

export function useStoredPreferences() {
  const queryClient = useQueryClient();

  const { data } = useQuery({
    ...preferencesQueryOptions,
    refetchOnWindowFocus: ({ queryKey }) =>
      queryClient.isMutating({ mutationKey: queryKey }) === 0
        ? 'always'
        : false,
  });

  useEffect(() => {
    if (data) {
      keepStored(CACHE, data);
    }
  }, [data]);

  const shortcuts = data?.shortcuts;

  useEffect(() => {
    if (shortcuts) {
      void desktop
        .setShortcuts({ shortcuts: currentShortcuts(shortcuts) })
        .catch(() => undefined);
    }
  }, [shortcuts]);
}

export function usePreference<K extends keyof Preferences>(key: K) {
  const queryClient = useQueryClient();

  const { data = defaultPreferences } = useQuery(preferencesQueryOptions);

  const save = useMutation({
    mutationKey: preferencesQueryOptions.queryKey,
    scope: { id: 'preferences' },
    mutationFn: (value: Preferences[K]) =>
      call(client.preferences.$patch({ json: { [key]: value } })),
    onMutate: async (value) => {
      const { queryKey } = preferencesQueryOptions;

      await queryClient.cancelQueries({ queryKey });

      queryClient.setQueryData(queryKey, (current) => ({
        ...(current ?? data),
        [key]: value,
      }));
    },
    onSettled: () => {
      const { queryKey } = preferencesQueryOptions;

      return queryClient.isMutating({ mutationKey: queryKey }) === 1
        ? queryClient.invalidateQueries({ queryKey })
        : undefined;
    },
  });

  return [data[key], (value: Preferences[K]) => save.mutate(value)] as const;
}
