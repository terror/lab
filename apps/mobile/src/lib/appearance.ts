import type { Theme } from '@lab/client/phone';
import * as SecureStore from 'expo-secure-store';
import { Appearance } from 'react-native';

const KEY = 'theme';

export function followTheme(theme: Theme) {
  Appearance.setColorScheme(theme === 'system' ? 'unspecified' : theme);

  SecureStore.setItem(KEY, theme);
}

export function restoreTheme() {
  const theme = SecureStore.getItem(KEY);

  if (theme === 'dark' || theme === 'light') {
    Appearance.setColorScheme(theme);
  }
}
