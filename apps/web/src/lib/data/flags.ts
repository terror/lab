import type { Flag } from '@lab/protocol/preferences';

import { lastPreferences, usePreference } from './preferences';

export const flagDetails: Record<Flag, { description: string; label: string }> =
  {
    words: {
      description: 'Fades in new text as Lab writes. Made by Pierre.',
      label: 'Words for replies',
    },
  };

export function lastFlag(flag: Flag) {
  return lastPreferences().flags[flag] ?? false;
}

export function useFlag(flag: Flag) {
  const [flags, setFlags] = usePreference('flags');

  return [
    flags[flag] ?? false,
    (on: boolean) => setFlags({ ...flags, [flag]: on }),
  ] as const;
}
