import { renderHookWithQuery, stubFetch } from '@/test/helpers';
import { defaultPreferences } from '@lab/server/schemas';
import { expect, test, vi } from 'vitest';

import { usePreference, useStoredPreferences } from './preferences';

test('settings cached before a new one existed still apply while loading', async () => {
  window.localStorage.setItem(
    'lab:foo:preferences',
    JSON.stringify({ lineNumbers: true, theme: 'dark' })
  );

  stubFetch(() => new Promise<Response>(() => {}));

  const { result } = await renderHookWithQuery(() => [
    usePreference('theme')[0],
    usePreference('chatSort')[0],
  ]);

  expect(result.current).toEqual(['dark', 'activity']);
});

test('the phone app hears about the saved theme and not the default', async () => {
  const postMessage = vi.fn();

  window.ReactNativeWebView = { postMessage };

  stubFetch(() =>
    Response.json({
      preferences: { chatSort: 'activity', lineNumbers: false, theme: 'dark' },
    })
  );

  await renderHookWithQuery(() => useStoredPreferences());

  await expect
    .poll(() => postMessage.mock.calls)
    .toEqual([[JSON.stringify({ theme: 'dark', type: 'theme' })]]);

  delete window.ReactNativeWebView;
});

test('the desktop menu hears about changed shortcuts', async () => {
  const invoke = vi.fn(async () => {});

  window.labDesktop = { invoke };

  stubFetch(() =>
    Response.json({
      preferences: {
        ...defaultPreferences,
        shortcuts: { search: 'CmdOrCtrl+KeyJ' },
      },
    })
  );

  await renderHookWithQuery(() => useStoredPreferences());

  await expect
    .poll(() => invoke.mock.lastCall)
    .toEqual([
      'set_shortcuts',
      {
        shortcuts: {
          'new-chat': 'CmdOrCtrl+KeyN',
          search: 'CmdOrCtrl+KeyJ',
          settings: 'CmdOrCtrl+Comma',
        },
      },
    ]);

  delete window.labDesktop;
});
