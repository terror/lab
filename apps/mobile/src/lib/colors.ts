import { useColorScheme } from 'react-native';

const light = {
  attention: '#f09082',
  attentionInk: '#b5483b',
  background: '#ffffff',
  border: '#e5e5e5',
  card: '#ffffff',
  destructive: '#c90009',
  foreground: '#0a0a0a',
  link: '#2b6f8c',
  muted: '#f5f5f5',
  mutedForeground: '#696969',
  panel: '#f5f5f5',
  primary: '#171717',
  primaryForeground: '#fafafa',
};

const dark: typeof light = {
  attention: '#f09082',
  attentionInk: '#f5a497',
  background: '#0a0a0a',
  border: '#262626',
  card: '#171717',
  destructive: '#ff6467',
  foreground: '#fafafa',
  link: '#7fc3e0',
  muted: '#262626',
  mutedForeground: '#a1a1a1',
  panel: '#171717',
  primary: '#e5e5e5',
  primaryForeground: '#171717',
};

export function useColors() {
  return useColorScheme() === 'dark' ? dark : light;
}
