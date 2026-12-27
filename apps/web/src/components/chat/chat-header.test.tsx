import { Toaster } from '@/components/ui/sonner';
import { queryClient } from '@/lib/data/query-client';
import { renderWithRouter, sent, stubFetch } from '@/test/helpers';
import type { QueryClient } from '@tanstack/react-query';
import { expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';

import { ChatHeader, MobileChatHeader } from './chat-header';

async function renderHeader(
  title: string | null,
  pinned: boolean,
  client?: QueryClient,
  Header = ChatHeader
) {
  const fetch = stubFetch(({ pathname }) => {
    if (pathname === '/api/trash/conversation/1/restore') {
      return Response.json({ error: 'Not in the Trash' }, { status: 404 });
    }

    if (pathname === '/api/conversations/1') {
      return Response.json({
        forks: [],
        id: 1,
        pinned,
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

async function read(title: string | null, pinned: boolean) {
  const { screen } = await renderHeader(title, pinned);

  const pin = screen.getByRole('button', { name: pinned ? 'Unpin' : 'Pin' });

  await expect.element(screen.getByRole('link', { name: 'bar' })).toBeVisible();
  await expect.element(pin).toBeVisible();

  const shown = {
    heading: screen.getByRole('heading').element().textContent,
    pressed: pin.element().getAttribute('aria-pressed'),
    project: screen.getByRole('link').element().getAttribute('href'),
  };

  await screen.unmount();

  return shown;
}

test('the chat header shows the title, project and pin state', async () => {
  expect([await read('foo', true), await read(null, false)]).toEqual([
    { heading: 'foo', pressed: 'true', project: '/projects/7' },
    { heading: 'Untitled chat', pressed: 'false', project: '/projects/7' },
  ]);
});

test.for([
  ['chat header', ChatHeader] as const,
  ['chat header on a phone', MobileChatHeader] as const,
])('the %s renames the chat from its menu', async ([, Header]) => {
  const { fetch, screen } = await renderHeader('foo', false, undefined, Header);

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

test('a second Pin click before the pins reload unpins the chat', async () => {
  const { fetch, screen } = await renderHeader('foo', false);

  await expect.element(screen.getByRole('link', { name: 'bar' })).toBeVisible();

  const patched = Promise.withResolvers<Response>();

  fetch.mockImplementationOnce(() => patched.promise);

  const pin = screen.getByRole('button', { name: /^(Pin|Unpin)$/ });

  await pin.click();
  await pin.click();

  patched.resolve(new Response(null, { status: 204 }));

  await expect
    .poll(() => sent(fetch, 'PATCH').map(([, , body]) => body))
    .toEqual([
      JSON.stringify({ pinned: true }),
      JSON.stringify({ pinned: false }),
    ]);
});

test('an undo that fails says why', async () => {
  const { screen } = await renderHeader('foo', false, queryClient);

  await screen.getByRole('button', { name: 'Options for foo' }).click();
  await screen.getByRole('menuitem', { name: 'Delete' }).click();
  await screen.getByRole('button', { name: 'Undo' }).click();

  await expect.element(screen.getByText('Not in the Trash')).toBeVisible();
});
