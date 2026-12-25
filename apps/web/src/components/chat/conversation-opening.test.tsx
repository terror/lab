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

async function openApp() {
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

    if (pathname === '/api/schedules') {
      return Response.json({ tasks: [] });
    }

    if (pathname === '/api/trash') {
      return Response.json({ items: [] });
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

  return { fetch, screen };
}

test('a page appears in one transition with its list already loaded', async () => {
  const { screen } = await openApp();

  const transition = vi.spyOn(document, 'startViewTransition');

  const seen = new Set<boolean>();

  const observer = new MutationObserver(() => {
    if (document.querySelector('main h1')?.textContent === 'Scheduled') {
      seen.add(document.querySelector('main [aria-busy=true]') !== null);
    }
  });

  observer.observe(document.body, { childList: true, subtree: true });

  await screen.getByRole('button', { exact: true, name: 'Scheduled' }).click();

  await expect.element(screen.getByText('Nothing on the clock')).toBeVisible();

  observer.disconnect();

  expect([...seen]).toEqual([false]);
  expect(transition).toHaveBeenCalledOnce();
});

test('a chat loads once on hover and appears complete', async () => {
  const { fetch, screen } = await openApp();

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

test('a settings section appears in one transition with its list already loaded', async () => {
  const { screen } = await openApp();

  await router.navigate({ to: '/settings' });

  const transition = vi.spyOn(document, 'startViewTransition');

  const seen = new Set<boolean>();

  const observer = new MutationObserver(() => {
    if (document.querySelector('h1')?.textContent === 'Trash') {
      seen.add(document.querySelector('[aria-busy=true]') !== null);
    }
  });

  observer.observe(document.body, { childList: true, subtree: true });

  await screen
    .getByRole('link', { exact: true, name: 'Trash' })
    .first()
    .click();

  await expect
    .element(screen.getByRole('heading', { level: 1, name: 'Trash' }))
    .toBeVisible();

  observer.disconnect();

  expect([...seen]).toEqual([false]);
  expect(transition).toHaveBeenCalledOnce();
});
