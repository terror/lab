import { useCallback, useSyncExternalStore } from 'react';

export const PHONE = '(pointer: coarse) and (max-width: 767px)';

export function useMediaQuery(query: string) {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const media = window.matchMedia(query);

      media.addEventListener('change', onChange);

      return () => media.removeEventListener('change', onChange);
    },
    [query]
  );

  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches
  );
}

export function usePhone() {
  return useMediaQuery(PHONE);
}

export function useTouch() {
  return useMediaQuery('(pointer: coarse)');
}
