import { useSyncExternalStore } from 'react';

function subscribeDark(onChange: () => void) {
  const observer = new MutationObserver(onChange);

  observer.observe(document.documentElement, { attributeFilter: ['class'] });

  return () => observer.disconnect();
}

export function isDark() {
  return document.documentElement.classList.contains('dark');
}

export function useDark() {
  return useSyncExternalStore(subscribeDark, isDark);
}
