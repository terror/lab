import { host } from '@/lib/host';
import { currentShortcuts } from '@/lib/shortcuts';
import { keepStored, readLastStored, readStored } from '@/lib/storage';
import { defaultPreferences } from '@lab/protocol/preferences';
import { preferencesSchema } from '@lab/protocol/schemas';
import { queryOptions, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import type { z } from 'zod';

import { call, client } from './client';
import { useOptimisticMutation } from './mutations';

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
    if (shortcuts && host.can('shortcuts.set')) {
      void host
        .call('shortcuts.set', { shortcuts: currentShortcuts(shortcuts) })
        .catch(() => undefined);
    }
  }, [shortcuts]);
}

export function usePreference<K extends keyof Preferences>(key: K) {
  const { data = defaultPreferences } = useQuery(preferencesQueryOptions);

  const save = useOptimisticMutation({
    mutationFn: (value: Preferences[K]) =>
      call(client.preferences.$patch({ json: { [key]: value } })),
    queryKey: preferencesQueryOptions.queryKey,
    scope: 'preferences',
    update: (current, value) => ({ ...(current ?? data), [key]: value }),
  });

  return [data[key], (value: Preferences[K]) => save.mutate(value)] as const;
}
