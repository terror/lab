import { host } from '@/lib/host';
import { currentShortcuts, shortcutKeys } from '@/lib/shortcuts';
import { queryOptions, useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { useOptimisticMutation } from './mutations';
import { usePreference } from './preferences';

const askShortcutQueryOptions = queryOptions({
  queryFn: () => host.call('ask.shortcut'),
  queryKey: ['ask-shortcut'],
  retry: false,
  staleTime: Infinity,
});

export function useAskShortcut() {
  const { data } = useQuery({
    ...askShortcutQueryOptions,
    enabled: host.can('ask.shortcut'),
  });

  const { mutate } = useOptimisticMutation({
    mutationFn: (shortcut: string | null) =>
      host.call('ask.change', { shortcut }).catch(() => {
        throw new Error('Couldn’t change the shortcut. Try again.');
      }),
    queryKey: askShortcutQueryOptions.queryKey,
    update: (_current, shortcut) => shortcut,
  });

  return [data, mutate] as const;
}

export function useShortcutKeys() {
  const [changed] = usePreference('shortcuts');

  return useMemo(() => {
    const shortcuts = currentShortcuts(changed);

    return {
      'new-chat': shortcutKeys(shortcuts['new-chat']),
      search: shortcutKeys(shortcuts.search),
      settings: shortcutKeys(shortcuts.settings),
    };
  }, [changed]);
}
