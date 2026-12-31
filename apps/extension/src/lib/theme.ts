import { useEffect } from 'react';

const system = window.matchMedia('(prefers-color-scheme: dark)');

export function paintTheme(dark = system.matches) {
  document.documentElement.classList.toggle('dark', dark);
}

export function useTheme(dark?: boolean) {
  useEffect(() => {
    const paint = () => paintTheme(dark);

    paint();

    system.addEventListener('change', paint);

    return () => system.removeEventListener('change', paint);
  }, [dark]);
}
