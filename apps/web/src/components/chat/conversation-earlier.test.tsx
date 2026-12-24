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
import { expect, test, vi } from 'vitest';
import '@/index.css';

import { Conversation } from './conversation';

test('earlier messages load when their place in the transcript comes into view', async () => {
  vi.stubGlobal('EventSource', FakeEventSource);

  const fetch = stubFetch(({ pathname }) =>
    Response.json(
      pathname.endsWith('/entries') ? { items: [] } : { models: [] }
    )
  );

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

  FakeEventSource.current?.emit('value', {
    before: 4,
    conversation: { id: 1 },
    docs: {},
    entries: [
      { conversationId: 1, data: { text: 'foo' }, id: 5, kind: 'lab.message' },
    ],
  });

  await expect
    .poll(() =>
      fetch.mock.calls.some(([input]) =>
        requestUrl(input).pathname.endsWith('/entries')
      )
    )
    .toBe(true);
});

function entries(from: number, count: number) {
  return Array.from({ length: count }, (_, index) => ({
    conversationId: 1,
    data: { text: `foo ${from + index}` },
    id: from + index,
    kind: 'lab.message',
  }));
}

test('loading earlier messages leaves the ones on screen where they are', async () => {
  vi.stubGlobal('EventSource', FakeEventSource);

  const page = Promise.withResolvers<Response>();

  stubFetch(({ pathname }) =>
    pathname.endsWith('/entries') ? page.promise : Response.json({ models: [] })
  );

  const router = createRouter({
    history: createMemoryHistory(),
    routeTree: createRootRoute({
      component: () => (
        <TooltipProvider>
          <div className='flex h-100 flex-col'>
            <Conversation id={1} />
          </div>
        </TooltipProvider>
      ),
    }),
  });

  const { screen } = await renderWithQuery(<RouterProvider router={router} />);

  await expect.poll(() => FakeEventSource.current).toBeDefined();

  FakeEventSource.current?.emit('value', {
    before: 50,
    conversation: { id: 1 },
    docs: {},
    entries: entries(51, 20),
  });

  const message = screen.getByText('foo 52');

  await expect.element(message).toBeInTheDocument();

  const viewport = screen.getByRole('region', { name: 'Transcript' }).element();

  viewport.dispatchEvent(new WheelEvent('wheel', { bubbles: true }));
  viewport.scrollTop = 0;

  await expect.element(message).toBeInViewport();

  const top = () => Math.round(message.element().getBoundingClientRect().top);

  const before = top();

  page.resolve(Response.json({ items: entries(11, 40).toReversed() }));

  await expect.element(screen.getByText('foo 11')).toBeInTheDocument();
  await expect.poll(top).toBe(before);
});
