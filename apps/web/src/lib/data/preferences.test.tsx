import {
  renderHookWithQuery,
  stubFetch,
  stubPreferences,
} from '@/test/helpers';
import { defaultPreferences } from '@lab/protocol/preferences';
import { focusManager } from '@tanstack/react-query';
import { expect, onTestFinished, test, vi } from 'vitest';

import { useChatModel } from './models';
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

  stubPreferences();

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

function comeBack() {
  focusManager.setFocused(false);
  focusManager.setFocused(true);

  onTestFinished(() => focusManager.setFocused(undefined));
}

test('coming back picks up models and settings changed elsewhere', async () => {
  const server = { id: 'foo', theme: 'light' };

  stubFetch(({ pathname }) =>
    Response.json(
      pathname === '/api/models'
        ? { default: { id: server.id, provider: 'baz' }, models: [] }
        : { preferences: { ...defaultPreferences, theme: server.theme } }
    )
  );

  const { result } = await renderHookWithQuery(() => {
    useStoredPreferences();

    return [useChatModel()[0]?.id, usePreference('theme')[0]];
  });

  await expect.poll(() => result.current).toEqual(['foo', 'light']);

  Object.assign(server, { id: 'bar', theme: 'dark' });

  comeBack();

  await expect.poll(() => result.current).toEqual(['bar', 'dark']);
});

test('coming back does not undo a setting that is still saving', async () => {
  stubFetch((_, init) =>
    init?.method === 'PATCH'
      ? new Promise<Response>(() => {})
      : Response.json({ preferences: defaultPreferences })
  );

  const { result } = await renderHookWithQuery(() => {
    useStoredPreferences();

    return usePreference('lineNumbers');
  });

  result.current[1](!defaultPreferences.lineNumbers);

  await expect
    .poll(() => result.current[0])
    .toBe(!defaultPreferences.lineNumbers);

  comeBack();

  await new Promise((resolve) => setTimeout(resolve, 50));

  expect(result.current[0]).toBe(!defaultPreferences.lineNumbers);
});
