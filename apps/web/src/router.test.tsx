import { queryClient } from '@/lib/data/query-client';
import { renderWithQuery, stubFetch } from '@/test/helpers';
import { RouterProvider } from '@tanstack/react-router';
import { expect, test } from 'vitest';

import { router } from './router';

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
