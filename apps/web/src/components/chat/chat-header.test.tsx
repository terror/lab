import { Toaster } from '@/components/ui/sonner';
import { queryClient } from '@/lib/data/query-client';
import { renderWithRouter, sent, stubFetch } from '@/test/helpers';
import type { QueryClient } from '@tanstack/react-query';
import type { ComponentType } from 'react';
import { expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';

import { ChatHeader, MobileChatHeader } from './chat-header';

async function renderHeader(
  title: string | null,
  client?: QueryClient,
  Header: ComponentType<{ id: number }> = ChatHeader
) {
  const fetch = stubFetch(({ pathname }) => {
    if (pathname === '/api/trash/conversation/1/restore') {
      return Response.json({ error: 'Not in the Trash' }, { status: 404 });
    }

    if (pathname === '/api/conversations/1') {
      return Response.json({
        forks: [],
        id: 1,
        pinned: false,
        projectId: 7,
        running: false,
        title,
      });
    }

    if (pathname === '/api/projects') {
      return Response.json({
        projects: [{ chats: 1, id: 7, instructions: '', name: 'bar' }],
      });
    }

    return new Response(null, { status: 204 });
  });

  const { screen } = await renderWithRouter(
    () => (
      <>
        <Header id={1} />
        <Toaster />
      </>
    ),
    { client, path: '/c/1' }
  );

  return { fetch, screen };
}

async function read(title: string | null) {
  const { screen } = await renderHeader(title);

  await expect.element(screen.getByRole('link', { name: 'bar' })).toBeVisible();

  const shown = {
    heading: screen.getByRole('heading').element().textContent,
    project: screen.getByRole('link').element().getAttribute('href'),
  };

  await screen.unmount();

  return shown;
}

test('the chat header shows the title and project', async () => {
  expect([await read('foo'), await read(null)]).toEqual([
    { heading: 'foo', project: '/projects/7' },
    { heading: 'Untitled chat', project: '/projects/7' },
  ]);
});

test.for([
  ['chat header', ChatHeader] as const,
  ['chat header on a phone', MobileChatHeader] as const,
])('the %s renames the chat from its menu', async ([, Header]) => {
  const { fetch, screen } = await renderHeader('foo', undefined, Header);

  await expect.element(screen.getByText('foo')).toBeVisible();

  await screen.getByRole('button', { name: 'Options for foo' }).click();
  await screen.getByRole('menuitem', { name: 'Rename' }).click();

  await expect
    .element(screen.getByRole('textbox', { name: 'Chat title' }))
    .toHaveFocus();

  await userEvent.keyboard('baz{Enter}');

  await expect
    .poll(() => sent(fetch, 'PATCH'))
    .toEqual([
      ['PATCH', '/api/conversations/1', JSON.stringify({ title: 'baz' })],
    ]);

  await expect
    .element(screen.getByRole('button', { name: 'Options for foo' }))
    .toHaveFocus();
});

test('a second Pin before the pins reload unpins the chat', async () => {
  const { fetch, screen } = await renderHeader('foo');

  await expect.element(screen.getByRole('link', { name: 'bar' })).toBeVisible();

  const patched = Promise.withResolvers<Response>();

  fetch.mockImplementationOnce(() => patched.promise);

  const options = screen.getByRole('button', { name: 'Options for foo' });

  await options.click();
  await screen.getByRole('menuitem', { name: 'Pin' }).click();
  await options.click();
  await screen.getByRole('menuitem', { name: 'Unpin' }).click();

  patched.resolve(new Response(null, { status: 204 }));

  await expect
    .poll(() => sent(fetch, 'PATCH').map(([, , body]) => body))
    .toEqual([
      JSON.stringify({ pinned: true }),
      JSON.stringify({ pinned: false }),
    ]);
});

test('an undo that fails says why', async () => {
  const { screen } = await renderHeader('foo', queryClient);

  await screen.getByRole('button', { name: 'Options for foo' }).click();
  await screen.getByRole('menuitem', { name: 'Delete' }).click();
  await screen.getByRole('button', { name: 'Undo' }).click();

  await expect.element(screen.getByText('Not in the Trash')).toBeVisible();
});

test('a chat’s trace can be viewed before the rest of it loads', async () => {
  stubFetch(({ pathname }) => {
    switch (pathname) {
      case '/api/conversations/1':
        return new Promise<Response>(() => undefined);
      case '/api/preferences':
        return Response.json({ preferences: { developerMode: true } });
      default:
        return new Response(null, { status: 204 });
    }
  });

  const { screen } = await renderWithRouter(() => <MobileChatHeader id={1} />, {
    path: '/c/1',
  });

  await screen.getByRole('button', { name: /^Options for/ }).click();

  await expect
    .element(screen.getByRole('menuitem', { name: 'View trace' }))
    .toBeVisible();
});

test('a temporary chat can only be deleted, for good', async () => {
  const fetch = stubFetch(({ pathname }) =>
    pathname === '/api/conversations/1'
      ? Response.json({
          forks: [],
          id: 1,
          owned: true,
          pinned: false,
          projectId: null,
          running: false,
          temporary: true,
          title: null,
        })
      : new Response(null, { status: 204 })
  );

  const { screen } = await renderWithRouter(() => <ChatHeader id={1} />, {
    path: '/c/1',
  });

  await screen
    .getByRole('button', { name: 'Options for Temporary chat' })
    .click();

  expect(
    screen
      .getByRole('menuitem')
      .elements()
      .map((item) => item.textContent)
  ).toEqual(['Find in this chat', 'Delete']);

  await screen.getByRole('menuitem', { name: 'Delete' }).click();
  await screen.getByRole('button', { name: 'Delete' }).click();

  await expect
    .poll(() => sent(fetch, 'DELETE').map(([, path]) => path))
    .toEqual(['/api/conversations/1']);
});
