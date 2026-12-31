import '@/index.css';
import { useStoredPreferences } from '@/lib/data/preferences';
import { reduceMotion, renderHookWithQuery, stubFetch } from '@/test/helpers';
import { defaultPreferences } from '@lab/protocol/preferences';
import { act } from 'react';
import { expect, onTestFinished, test } from 'vitest';
import { cdp } from 'vitest/browser';

import page from '../../../index.html?raw';
import { type Theme, useTheme, useThemeClass } from './theme';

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

function scheme() {
  return getComputedStyle(document.documentElement).colorScheme;
}

test('the status bar and the browser’s own controls follow the theme', async () => {
  const bar = statusBar();

  const before = scheme();

  stubFetch(() =>
    Response.json({ preferences: { ...defaultPreferences, theme: 'dark' } })
  );

  await renderHookWithQuery(() => useThemeClass());

  await expect.poll(() => bar.content).toBe('#0a0a0a');

  expect([before, scheme()]).toEqual(['light', 'dark']);

  document.documentElement.className = '';
});

async function prefer(value: '' | 'dark' | 'light') {
  await cdp().send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-color-scheme', value }],
  });
}

async function changes(
  theme: Theme,
  change: (pick: (theme: Theme) => void) => unknown
) {
  let preferences = { ...defaultPreferences, theme };

  stubFetch((_url, init) => {
    if (init?.method === 'PATCH' && typeof init.body === 'string') {
      preferences = { ...preferences, ...JSON.parse(init.body) };
    }

    return Response.json({ preferences });
  });

  const { result, unmount } = await renderHookWithQuery(() => {
    useThemeClass();

    return useTheme();
  });

  await expect.poll(() => result.current[0]).toBe(theme);

  const seen: string[] = [];

  const observer = new MutationObserver((records) => {
    for (const { addedNodes, removedNodes, type } of records) {
      if (type === 'attributes') {
        seen.push(document.documentElement.className);
      } else if ([...addedNodes].some((node) => node.nodeName === 'CANVAS')) {
        seen.push('pour');
      } else if ([...removedNodes].some((node) => node.nodeName === 'CANVAS')) {
        seen.push('clear');
      }
    }
  });

  observer.observe(document.documentElement, { attributeFilter: ['class'] });
  observer.observe(document.body, { childList: true });

  await act(() => change(result.current[1]));

  await expect.poll(() => document.documentElement.className).toBe('dark');
  await expect.poll(() => document.querySelector('canvas')).toBeNull();

  observer.disconnect();

  await unmount();

  document.documentElement.className = '';

  return seen;
}

test('a theme you pick pours in, and one the system picks doesn’t', async () => {
  onTestFinished(() => prefer(''));

  await prefer('light');

  const picked = await changes('light', (pick) => pick('dark'));
  const followed = await changes('system', () => prefer('dark'));

  await reduceMotion();

  const reduced = await changes('light', (pick) => pick('dark'));

  expect({ followed, picked, reduced }).toEqual({
    followed: ['dark'],
    picked: ['pour', 'dark', 'clear'],
    reduced: ['dark'],
  });
});
