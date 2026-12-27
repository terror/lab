import { queryClient } from '@/lib/data/query-client';
import { FakeEventSource, renderWithQuery, stubFetch } from '@/test/helpers';
import { defaultPreferences } from '@lab/server/schemas';
import { RouterProvider } from '@tanstack/react-router';
import { expect, test, vi } from 'vitest';

import { router } from './router';

async function renderSignedIn() {
  vi.stubGlobal('EventSource', FakeEventSource);

  stubFetch(({ pathname }) => {
    if (pathname === '/api/auth/get-session') {
      return Response.json({
        session: {},
        user: { email: 'foo', id: 'foo', name: 'foo' },
      });
    }

    if (pathname === '/api/preferences') {
      return Response.json({ preferences: defaultPreferences });
    }

    return pathname.endsWith('/matches')
      ? Response.json({ entries: [2], words: [] })
      : Response.json({
          chats: [],
          conversations: [],
          forks: [],
          id: 1,
          models: [],
          next: null,
          projects: [],
          runs: [],
          waiting: [],
        });
  });

  const { screen } = await renderWithQuery(
    <RouterProvider router={router} />,
    queryClient
  );

  return screen;
}

test('a link to a found message opens the find bar', async () => {
  const screen = await renderSignedIn();

  void router.navigate({
    params: { id: 1 },
    search: { at: 2, q: '3' },
    to: '/c/$id',
  });

  await expect
    .element(screen.getByPlaceholder('Find in this chat…'))
    .toHaveValue('3');
});

test('a project address without a number goes home', async () => {
  await renderSignedIn();

  void router.navigate({ href: '/projects/foo', viewTransition: false });

  await expect.poll(() => router.state.location.pathname).toBe('/');
});
