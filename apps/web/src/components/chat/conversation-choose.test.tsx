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

test('typing while Lab asks a question answers it', async () => {
  vi.stubGlobal('EventSource', FakeEventSource);

  const fetch = stubFetch(({ pathname }) => {
    if (pathname === '/api/conversations/1/answers') {
      return new Response(null, { status: 204 });
    }

    return Response.json(
      pathname === '/api/conversations/1'
        ? { forks: [], id: 1, projectId: null, running: true }
        : { default: null, models: [] }
    );
  });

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
    docs: { 'pi.live': { run: {} } },
    entries: [
      {
        conversationId: 1,
        id: 1,
        kind: 'pi.assistant',
        model: [
          {
            content: [
              {
                arguments: { options: ['foo'], question: 'bar' },
                id: 'baz',
                name: 'ask_user',
                type: 'toolCall',
              },
            ],
            role: 'assistant',
            timestamp: 0,
          },
        ],
      },
    ],
  });

  const composer = screen.getByRole('textbox', { name: 'Message' });

  await composer.fill('qux');
  await screen.getByRole('button', { name: 'Answer' }).click();

  await expect.element(composer).toHaveValue('');

  expect(
    fetch.mock.calls.flatMap(([input, init]) =>
      init?.method === 'POST' && typeof init.body === 'string'
        ? [[requestUrl(input).pathname, JSON.parse(init.body)]]
        : []
    )
  ).toContainEqual([
    '/api/conversations/1/answers',
    { answer: 'qux', callId: 'baz' },
  ]);
});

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
