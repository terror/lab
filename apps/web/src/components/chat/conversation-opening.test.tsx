import { queryClient } from '@/lib/data/query-client';
import { router } from '@/router';
import {
  FakeEventSource,
  fetchedPaths,
  renderWithQuery,
  stubFetch,
} from '@/test/helpers';
import { RouterProvider } from '@tanstack/react-router';
import { expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';

test('a chat loads once on hover and appears complete', async () => {
  await page.viewport(1280, 800);

  FakeEventSource.current = undefined;

  vi.stubGlobal('EventSource', FakeEventSource);

  const chat = {
    forks: [],
    id: 1,
    owned: true,
    pinned: false,
    projectId: null,
    running: false,
    shared: null,
    title: 'foo',
    unread: false,
    waiting: false,
  };

  const fetch = stubFetch(({ pathname }) => {
    if (pathname === '/api/auth/get-session') {
      return Response.json({
        session: { id: 'bar' },
        user: { email: 'bar', id: 'bar', name: 'bar' },
      });
    }

    if (pathname === '/api/conversations') {
      return Response.json({ conversations: [chat], next: null });
    }

    if (pathname === '/api/conversations/1') {
      return Response.json(chat);
    }

    if (pathname === '/api/conversations/1/view') {
      return Response.json({
        view: {
          conversation: { id: 1 },
          docs: {},
          entries: [
            {
              conversationId: 1,
              data: { text: 'baz' },
              id: 1,
              kind: 'lab.message',
              model: [{ content: 'baz', role: 'user', timestamp: 0 }],
            },
          ],
        },
      });
    }

    return Response.json({}, { status: 500 });
  });

  const { screen } = await renderWithQuery(
    <RouterProvider router={router} />,
    queryClient
  );

  const link = screen.getByRole('link', { exact: true, name: 'foo' }).first();

  await link.hover();

  const views = () =>
    fetchedPaths(fetch).filter((path) => path === '/api/conversations/1/view');

  await expect.poll(views).toHaveLength(1);

  expect(FakeEventSource.current).toBeUndefined();

  const seen = new Set<string>();

  const observer = new MutationObserver(() => {
    const transcript = document.querySelector('[aria-label=Transcript]');

    if (transcript) {
      seen.add(
        `${document.querySelector('main h1')?.textContent}: ${transcript.textContent}`
      );
    }
  });

  observer.observe(document.body, { childList: true, subtree: true });

  await link.click();

  await expect.element(screen.getByText('baz')).toBeVisible();

  observer.disconnect();

  expect([...seen]).toEqual(['foo: baz']);
  expect(views()).toHaveLength(1);
});
