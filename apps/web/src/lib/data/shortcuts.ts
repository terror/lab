import { currentShortcuts, shortcutKeys } from '@/lib/shortcuts';
import { useMemo } from 'react';

import { usePreference } from './preferences';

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
