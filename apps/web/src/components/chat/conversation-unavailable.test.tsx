import { FakeEventSource, renderWithRouter, stubFetch } from '@/test/helpers';
import { expect, test, vi } from 'vitest';

import { Conversation } from './conversation';

async function openChat(down: boolean) {
  vi.stubGlobal('EventSource', FakeEventSource);

  const server = { down };

  stubFetch(({ pathname }) => {
    if (server.down) {
      return Response.json({ error: 'foo' }, { status: 502 });
    }

    if (pathname === '/api/conversations/1') {
      return Response.json({ forks: [], projectId: null, title: 'bar' });
    }

    return Response.json({});
  });

  return {
    server,
    ...(await renderWithRouter(() => <Conversation id={1} />)),
  };
}

test('a chat stays open when a refresh fails', async () => {
  const { client, screen, server } = await openChat(false);

  await expect
    .element(screen.getByRole('heading', { name: 'bar' }))
    .toBeInTheDocument();

  server.down = true;

  await client.refetchQueries();
  await new Promise((resolve) => setTimeout(resolve, 100));

  await expect
    .element(screen.getByRole('heading', { name: 'bar' }))
    .toBeInTheDocument();
  await expect
    .element(screen.getByText('This chat isn’t available'))
    .not.toBeInTheDocument();
});

test('a chat that fails to load can be retried', async () => {
  const { screen, server } = await openChat(true);

  await expect
    .element(screen.getByText('Couldn’t load this chat'))
    .toBeInTheDocument();

  server.down = false;

  await screen.getByRole('button', { name: 'Retry' }).click();

  await expect
    .element(screen.getByRole('heading', { name: 'bar' }))
    .toBeInTheDocument();
});
