import { useSyncExternalStore } from 'react';

export function subscribeHidden(onChange: () => void) {
  document.addEventListener('visibilitychange', onChange);

  return () => document.removeEventListener('visibilitychange', onChange);
}

export function useHidden() {
  return useSyncExternalStore(subscribeHidden, () => document.hidden);
}
