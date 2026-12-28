import { useStoredPreferences } from '@/lib/data/preferences';
import { renderHookWithQuery, stubFetch } from '@/test/helpers';
import { defaultPreferences } from '@lab/protocol/preferences';
import { expect, onTestFinished, test } from 'vitest';

import page from '../../../index.html?raw';
import { useThemeClass } from './theme';

function statusBar() {
  const meta = document.createElement('meta');

  meta.name = 'theme-color';
  document.head.append(meta);

  onTestFinished(() => meta.remove());

  return meta;
}

function paint() {
  const script = document.createElement('script');

  script.textContent =
    new DOMParser().parseFromString(page, 'text/html').querySelector('script')
      ?.textContent ?? '';

  document.head.append(script);
  script.remove();

  const { className, dataset, style } = document.documentElement;

  return [
    className,
    dataset.font,
    dataset.codeFont,
    style.getPropertyValue('--font-chosen'),
    style.getPropertyValue('--font-code-chosen'),
    style.fontSize,
  ];
}

test('the page paints with the theme and fonts saved in preferences', async () => {
  const bar = statusBar();

  stubFetch(() =>
    Response.json({
      preferences: {
        ...defaultPreferences,
        codeFont: 'Foo Mono',
        font: 'serif',
        fontSize: 20,
        theme: 'dark',
      },
    })
  );

  await renderHookWithQuery(() => useStoredPreferences());

  await expect
    .poll(paint)
    .toEqual(['dark', 'serif', 'Foo Mono', '"serif"', '"Foo Mono"', '125%']);

  expect(bar.content).toBe('#0a0a0a');

  document.documentElement.className = '';
  document.documentElement.removeAttribute('style');
  delete document.documentElement.dataset.font;
  delete document.documentElement.dataset.codeFont;
});

test('the status bar follows the theme', async () => {
  const bar = statusBar();

  stubFetch(() =>
    Response.json({ preferences: { ...defaultPreferences, theme: 'dark' } })
  );

  await renderHookWithQuery(() => useThemeClass());

  await expect.poll(() => bar.content).toBe('#0a0a0a');

  document.documentElement.className = '';
});
