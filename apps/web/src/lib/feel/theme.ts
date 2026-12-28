import { type Preferences, usePreference } from '@/lib/data/preferences';
import { useMediaQuery } from '@/lib/media';
import { inPhoneApp } from '@/lib/native';
import { useEffect } from 'react';

import { isDark } from './dark';
import { useMoment } from './moment';
import { pour } from './theme-pour';

export type Theme = Preferences['theme'];

let chosen: Theme | undefined;

export function useTheme() {
  const [theme, setTheme] = usePreference('theme');

  const chooseTheme = (next: Theme) => {
    if (next !== theme) {
      chosen = next;
    }

    setTheme(next);
  };

  return [theme, chooseTheme] as const;
}

function paint(dark: boolean) {
  document.documentElement.classList.toggle('dark', dark);

  document
    .querySelector('meta[name=theme-color]')
    ?.setAttribute('content', dark ? '#0a0a0a' : '#ffffff');
}

export function useThemeClass() {
  const [theme] = usePreference('theme');
  const prefersDark = useMediaQuery('(prefers-color-scheme: dark)');
  const { play } = useMoment('theme.pour');

  const dark = theme === 'dark' || (theme === 'system' && prefersDark);

  useEffect(() => {
    const picked = chosen === theme;

    chosen = undefined;

    if (picked && dark !== isDark() && !inPhoneApp() && play()) {
      return pour(dark, () => paint(dark));
    }

    paint(dark);

    return undefined;
  }, [dark, play, theme]);
}
