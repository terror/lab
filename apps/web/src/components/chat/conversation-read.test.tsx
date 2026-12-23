import { TooltipProvider } from '@/components/ui/tooltip';
import {
  FakeEventSource,
  renderWithQuery,
  requestUrl,
  stubFetch,
} from '@/test/helpers';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from '@tanstack/react-router';
import { afterEach, expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';

import { Conversation } from './conversation';

afterEach(() => {
  Reflect.deleteProperty(document, 'hidden');
  FakeEventSource.current = undefined;
});

function hide(hidden: boolean) {
  Object.defineProperty(document, 'hidden', {
    configurable: true,
    get: () => hidden,
  });

  document.dispatchEvent(new Event('visibilitychange'));
}

async function open() {
  vi.stubGlobal('EventSource', FakeEventSource);

  const fetch = stubFetch(() => Response.json({}));

  const router = createRouter({
    history: createMemoryHistory(),
    routeTree: createRootRoute({
      component: () => (
        <TooltipProvider>
          <Conversation id={1} />
        </TooltipProvider>
      ),
    }),
  });

  await renderWithQuery(<RouterProvider router={router} />);

  await expect.poll(() => FakeEventSource.current).toBeDefined();

  return (method: string) =>
    fetch.mock.calls
      .filter(([, init]) => (init?.method ?? 'GET') === method)
      .map(([input]) => requestUrl(input).pathname);
}

function arrive(run?: object) {
  FakeEventSource.current?.emit('value', {
    conversation: { id: 1 },
    docs: { 'pi.live': { run } },
    entries: [],
  });
}

test('viewing an idle chat marks it read once it arrives, and loads it once', async () => {
  const requests = await open();

  await new Promise(requestAnimationFrame);

  expect(requests('POST')).toEqual([]);

  arrive();

  await expect
    .poll(() => requests('POST'))
    .toEqual(['/api/conversations/1/read']);
  await new Promise((resolve) => setTimeout(resolve, 50));

  expect(
    requests('GET').filter((path) => path === '/api/conversations/1')
  ).toEqual(['/api/conversations/1']);
});

test('a run that ends refreshes the chat it ran in', async () => {
  const requests = await open();

  arrive({});

  await expect
    .element(page.getByRole('button', { name: 'Stop' }))
    .toBeVisible();

  arrive();

  await expect
    .poll(() =>
      requests('GET').filter((path) => path === '/api/conversations/1')
    )
    .toHaveLength(2);

  expect(requests('POST')).toEqual(['/api/conversations/1/read']);
});

test('a chat in a hidden tab stays unread until the tab returns', async () => {
  hide(true);

  const requests = await open();

  const posts = () => requests('POST');

  arrive();

  await new Promise(requestAnimationFrame);
  await new Promise(requestAnimationFrame);

  expect(posts()).toEqual([]);

  hide(false);
  hide(true);
  hide(false);

  await expect.poll(posts).toEqual(['/api/conversations/1/read']);
});
