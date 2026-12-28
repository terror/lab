import type { Theme } from './theme';

export const themes: { label: string; value: Theme }[] = [
  { label: 'Light', value: 'light' },
  { label: 'Dark', value: 'dark' },
  { label: 'System', value: 'system' },
];

export const fonts = {
  codeFont: [{ label: 'System', value: 'system' }],
  font: [
    { label: 'Inter', value: 'inter' },
    { label: 'System', value: 'system' },
    { label: 'Serif', value: 'serif' },
    { label: 'Rounded', value: 'rounded' },
    { label: 'Mono', value: 'mono' },
  ],
};
