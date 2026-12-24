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
import { userEvent } from 'vitest/browser';
import '@/index.css';

import { Conversation } from './conversation';

test('text selected in a reply can be quoted in the next message', async () => {
  vi.stubGlobal('EventSource', FakeEventSource);

  const fetch = stubFetch(({ pathname }) =>
    Response.json(
      pathname === '/api/conversations/1'
        ? { forks: [], id: 1, projectId: null, running: false }
        : { default: null, models: [] }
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

  const { screen } = await renderWithQuery(<RouterProvider router={router} />);

  await expect.poll(() => FakeEventSource.current).toBeDefined();

  FakeEventSource.current?.emit('value', {
    conversation: { id: 1 },
    docs: { 'pi.live': {} },
    entries: [
      {
        conversationId: 1,
        id: 1,
        kind: 'pi.assistant',
        model: [
          {
            content: [{ text: 'foo bar', type: 'text' }],
            role: 'assistant',
            timestamp: 0,
          },
        ],
      },
    ],
  });

  await screen.getByText('foo bar').tripleClick();
  await screen.getByRole('button', { exact: true, name: 'Quote' }).click();

  const composer = screen.getByRole('textbox');

  await expect.element(composer).toHaveFocus();
  await expect
    .element(screen.getByRole('list', { name: 'Quotes' }))
    .toHaveTextContent('foo bar');

  await userEvent.keyboard('baz{Enter}');

  const sent = () =>
    fetch.mock.calls.flatMap(([input, init]) =>
      requestUrl(input).pathname === '/api/conversations/1/messages'
        ? [init?.body]
        : []
    );

  await expect.poll(sent).toEqual([
    JSON.stringify({
      attachments: [],
      content: '> foo bar\n\nbaz',
      steer: false,
    }),
  ]);
  await expect
    .element(screen.getByRole('list', { name: 'Quotes' }))
    .not.toBeInTheDocument();
});
