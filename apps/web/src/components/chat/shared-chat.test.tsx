import '@/index.css';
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
import { page } from 'vitest/browser';

import { Conversation } from './conversation';

const foo = { id: 'foo', image: null, name: 'foo' };
const bar = { id: 'bar', image: null, name: 'bar' };
const baz = { id: 'baz', image: null, name: 'baz' };

async function open(owned: boolean) {
  await page.viewport(1024, 768);

  vi.stubGlobal('EventSource', FakeEventSource);

  const responses: Record<string, unknown> = {
    '/api/conversations/1': {
      forks: [],
      id: 1,
      owned,
      pinned: false,
      projectId: null,
      running: false,
      shared: { owner: foo, people: [bar] },
      title: 'qux',
    },
    '/api/conversations/people': { people: [bar, baz] },
    '/api/models': { default: null, models: [] },
  };

  const fetch = stubFetch(({ pathname }, init) =>
    pathname in responses && (init?.method ?? 'GET') === 'GET'
      ? Response.json(responses[pathname])
      : new Response(null, { status: 204 })
  );

  const router = createRouter({
    history: createMemoryHistory({ initialEntries: ['/c/1'] }),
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
        data: { text: 'corge' },
        id: 1,
        kind: 'lab.message',
        model: [{ content: 'corge', role: 'user', timestamp: 0 }],
      },
      {
        conversationId: 1,
        id: 2,
        kind: 'pi.assistant',
        model: [
          {
            content: [
              {
                text: '```card\nroot = Card([foo])\nfoo = Choices([Choice("grault")])\n```',
                type: 'text',
              },
            ],
            role: 'assistant',
            timestamp: 0,
          },
        ],
      },
    ],
  });

  await expect.element(screen.getByText('corge')).toBeVisible();

  const sent = () =>
    fetch.mock.calls
      .filter(([, init]) => (init?.method ?? 'GET') !== 'GET')
      .map(([input, init]) => [
        init?.method,
        requestUrl(input).pathname,
        init?.body,
      ])
      .filter(([, path]) => path !== '/api/conversations/1/read');

  return { router, screen, sent };
}

test('someone reading along can’t write, choose or manage the chat', async () => {
  const { router, screen, sent } = await open(false);

  await expect
    .element(
      screen.getByText('foo started this chat, so only they can write in it.')
    )
    .toBeVisible();
  await expect
    .element(screen.getByRole('button', { name: 'grault' }))
    .toBeDisabled();

  expect(screen.getByRole('textbox').query()).toBeNull();
  expect(screen.getByRole('button', { name: 'Pin' }).query()).toBeNull();

  await screen.getByRole('button', { name: 'Chat options' }).click();

  expect(
    screen
      .getByRole('menuitem')
      .elements()
      .map(({ textContent }) => textContent)
  ).toEqual(['People', 'Leave chat']);

  await screen.getByRole('menuitem', { name: 'Leave chat' }).click();
  await screen.getByRole('button', { name: 'Leave chat' }).click();

  await expect
    .poll(sent)
    .toEqual([['POST', '/api/conversations/1/leave', undefined]]);
  await expect.poll(() => router.state.location.pathname).toBe('/');
});

test('the owner chooses who can read a shared chat', async () => {
  const { screen, sent } = await open(true);

  await expect.element(screen.getByRole('textbox')).toBeVisible();

  expect(screen.getByRole('button', { name: 'Edit' }).query()).toBeNull();

  await screen.getByRole('button', { name: 'People in this chat' }).click();

  await expect
    .element(screen.getByRole('checkbox', { name: 'bar' }))
    .toBeChecked();

  await screen.getByRole('checkbox', { name: 'bar' }).click();
  await screen.getByRole('checkbox', { name: 'baz' }).click();
  await screen.getByRole('button', { name: 'Save' }).click();

  await expect
    .poll(sent)
    .toEqual([
      [
        'PUT',
        '/api/conversations/1/people',
        JSON.stringify({ people: ['baz'] }),
      ],
    ]);
  await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument();
});
