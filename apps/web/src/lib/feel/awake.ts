import { useEffect } from 'react';

export function useAwake(active: boolean) {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) {
      return undefined;
    }

    const lock = navigator.wakeLock.request('screen').catch(() => undefined);

    return () => void lock.then((held) => held?.release());
  }, [active]);
}
