import '@/index.css';
import { queryClient } from '@/lib/data/query-client';
import { router } from '@/router';
import { renderWithQuery, stubFetch } from '@/test/helpers';
import { defaultPreferences } from '@lab/server/schemas';
import { RouterProvider } from '@tanstack/react-router';
import { expect, test } from 'vitest';

async function renderWorkspace() {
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

    return Response.json({
      chats: [],
      conversations: [],
      models: [],
      next: null,
      projects: [],
      runs: [],
      waiting: [],
    });
  });

  const { screen } = await renderWithQuery(
    <div style={{ height: 300, position: 'relative' }}>
      <RouterProvider router={router} />
    </div>,
    queryClient
  );

  return screen;
}

test('new chat puts the cursor in the message box, even from home', async () => {
  const screen = await renderWorkspace();

  const start = screen.getByRole('button', { name: 'New chat' }).last();

  for (const _ of [1, 2]) {
    await start.click();

    await expect.element(screen.getByLabelText('Message')).toHaveFocus();
  }
});

test('the workspace fits the page even when the screen is taller', async () => {
  const screen = await renderWorkspace();

  await expect
    .poll(
      () => screen.getByRole('main').element().getBoundingClientRect().bottom
    )
    .toBe(300);
});

test('the phone header names every page but home', async () => {
  const screen = await renderWorkspace();

  const title = () => screen.getByRole('banner').element().textContent;

  await expect.poll(title).toBe('');

  await router.navigate({ to: '/scheduled', viewTransition: false });

  await expect.poll(title).toBe('Scheduled');
});
