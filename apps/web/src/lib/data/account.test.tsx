import { router } from '@/router';
import {
  renderHookWithQuery,
  renderWithQuery,
  stubFetch,
} from '@/test/helpers';
import { defaultPreferences } from '@lab/protocol/preferences';
import { QueryClient } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import { expect, test } from 'vitest';

import { enterAccount } from './account';
import { useDraft, writeDraft } from './drafts';
import { keepFirstRequest } from './first-request';
import { useHint } from './hints';
import { preferencesQueryOptions } from './preferences';
import { queryClient } from './query-client';
import { loadedVersionQueryOptions } from './version';

function loaded() {
  return [
    queryClient.getQueryData(preferencesQueryOptions.queryKey)?.hints,
    queryClient.getQueryData(loadedVersionQueryOptions.queryKey),
  ];
}

test('the next person signed in sees nothing loaded for the last one', async () => {
  const server = { user: 'foo' };

  stubFetch(({ pathname }) => {
    const { user } = server;

    const replies: Record<string, unknown> = {
      '/api/auth/get-session': { session: {}, user: { id: user } },
      '/api/preferences': {
        preferences: { ...defaultPreferences, hints: [user] },
      },
      '/api/version': { version: user },
    };

    return pathname in replies
      ? Response.json(replies[pathname])
      : new Response(null, { status: 500 });
  });

  await renderWithQuery(<RouterProvider router={router} />, queryClient);

  await expect.poll(loaded).toEqual([['foo'], { version: 'foo' }]);

  server.user = 'bar';

  document.dispatchEvent(new Event('visibilitychange'));

  await expect.poll(loaded).toEqual([['bar'], { version: 'foo' }]);
});

test('a hint shown to one person leaves the next person theirs', async () => {
  const client = new QueryClient();

  stubFetch((_, init) =>
    Response.json({
      fresh: init?.method === 'POST',
      preferences: defaultPreferences,
    })
  );

  const hint = (id: string) =>
    renderHookWithQuery(() => useHint(id, true).show, client);

  enterAccount('foo', client);

  const first = await hint('bar');

  await expect.poll(() => first.result.current).toBe(true);

  await first.unmount();

  enterAccount('baz', client);

  const second = await hint('qux');

  await expect.poll(() => second.result.current).toBe(true);
});

test('a request from before signing in lands in the message box once, after what is there', async () => {
  const client = new QueryClient();

  keepFirstRequest(' foo ');
  window.localStorage.clear();
  enterAccount('foo', client);
  enterAccount('foo', client);

  const { result } = await renderHookWithQuery(
    () => useDraft('new')[0],
    client
  );

  expect(result.current).toBe('foo');

  writeDraft('new', 'bar');
  keepFirstRequest('baz');
  enterAccount('foo', client);

  await expect.poll(() => result.current).toBe('bar\n\nbaz');
});
