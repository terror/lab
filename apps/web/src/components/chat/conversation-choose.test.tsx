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

function reply(id: number, label: string) {
  return {
    conversationId: 1,
    id,
    kind: 'pi.assistant',
    model: [
      {
        content: [
          {
            text: `\`\`\`card\nroot = Card([foo])\nfoo = Choices([Choice("${label}")])\n\`\`\``,
            type: 'text',
          },
        ],
        role: 'assistant',
        timestamp: 0,
      },
    ],
  };
}

test('choosing from the latest reply sends it as a message and keeps the draft', async () => {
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
      reply(1, 'foo'),
      {
        conversationId: 1,
        data: { text: 'bar' },
        id: 2,
        kind: 'lab.message',
        model: [{ content: 'bar', role: 'user', timestamp: 0 }],
      },
      reply(3, 'baz'),
    ],
  });

  await expect
    .element(screen.getByRole('button', { exact: true, name: 'foo' }))
    .toBeDisabled();

  const composer = screen.getByRole('textbox');

  await composer.fill('bob');

  await screen.getByRole('button', { exact: true, name: 'baz' }).click();

  const sent = () =>
    fetch.mock.calls.flatMap(([input, init]) =>
      requestUrl(input).pathname === '/api/conversations/1/messages'
        ? [init?.body]
        : []
    );

  await expect
    .poll(sent)
    .toEqual([
      JSON.stringify({ attachments: [], content: 'baz', steer: false }),
    ]);
  await expect.element(composer).toHaveValue('bob');
});
