import { type Preferences, usePreference } from '@/lib/data/preferences';
import { useMediaQuery } from '@/lib/media';
import { useEffect } from 'react';

export type Theme = Preferences['theme'];

export function useThemeClass() {
  const [theme] = usePreference('theme');
  const prefersDark = useMediaQuery('(prefers-color-scheme: dark)');

  const dark = theme === 'dark' || (theme === 'system' && prefersDark);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);

    document
      .querySelector('meta[name=theme-color]')
      ?.setAttribute('content', dark ? '#0a0a0a' : '#ffffff');
  }, [dark]);
}
