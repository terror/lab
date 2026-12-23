import { queryClient } from '@/lib/data/query-client';
import { fetchedPaths, renderWithQuery, stubFetch } from '@/test/helpers';
import { RouterProvider } from '@tanstack/react-router';
import { afterEach, expect, test, vi } from 'vitest';

import { router } from './router';

afterEach(() => {
  delete window.labDesktop;
});

test('an unreachable server offers a retry instead of signing in again', async () => {
  const server = { down: true };

  stubFetch(({ pathname }) => {
    if (server.down) {
      return Response.json({ error: 'foo' }, { status: 502 });
    }

    return pathname === '/api/auth/get-session'
      ? Response.json(null)
      : new Response(null, { status: 401 });
  });

  const { screen } = await renderWithQuery(
    <RouterProvider router={router} />,
    queryClient
  );

  await expect.element(screen.getByText('Couldn’t load Lab')).toBeVisible();

  server.down = false;

  await screen.getByRole('button', { name: 'Retry' }).click();

  await expect
    .element(screen.getByRole('button', { name: 'Continue with Google' }))
    .toBeVisible();
});

test('coming back to the app while signing in keeps the sign-in going', async () => {
  window.labDesktop = { invoke: vi.fn() };

  vi.spyOn(window, 'open').mockReturnValue(null);

  const session = { checking: false };

  const never = new Promise<Response>(() => undefined);

  const fetch = stubFetch(({ pathname }) =>
    session.checking && pathname === '/api/auth/get-session'
      ? never
      : Response.json(null)
  );

  const { screen } = await renderWithQuery(
    <RouterProvider router={router} />,
    queryClient
  );

  await screen.getByRole('button', { name: 'Continue with Google' }).click();

  await expect
    .element(screen.getByText('Finish signing in from your browser.'))
    .toBeVisible();

  session.checking = true;

  const checks = () =>
    fetchedPaths(fetch).filter((path) => path === '/api/auth/get-session')
      .length;

  const before = checks();

  document.dispatchEvent(new Event('visibilitychange'));

  await expect.poll(checks).toBe(before + 1);

  window.dispatchEvent(new CustomEvent('lab:signed-in', { detail: 'foo' }));

  await expect
    .poll(() => fetchedPaths(fetch))
    .toContain('/api/auth/handoff/accept');
});

test('the chat lists load without waiting for models or projects', async () => {
  queryClient.clear();

  const never = new Promise<Response>(() => undefined);

  const fetch = stubFetch(({ pathname }) =>
    ['/api/models', '/api/projects'].includes(pathname)
      ? never
      : Response.json({})
  );

  void router.load();

  await expect
    .poll(() =>
      fetchedPaths(fetch).filter((path) =>
        path.startsWith('/api/conversations?')
      )
    )
    .toHaveLength(2);
});
