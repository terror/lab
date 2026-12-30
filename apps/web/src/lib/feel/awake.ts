import { useEffect } from 'react';

import { useHidden } from './hidden';

export function useAwake(active: boolean) {
  const hidden = useHidden();

  useEffect(() => {
    if (!active || hidden || !('wakeLock' in navigator)) {
      return undefined;
    }

    const lock = navigator.wakeLock.request('screen').catch(() => undefined);

    return () => void lock.then((held) => held?.release());
  }, [active, hidden]);
}
