import { renderHookWithQuery, stubFetch } from '@/test/helpers';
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
