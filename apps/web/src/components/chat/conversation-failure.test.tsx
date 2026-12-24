import '@/index.css';
import { TooltipProvider } from '@/components/ui/tooltip';
import {
  FakeEventSource,
  fetchedPaths,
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

import { Conversation } from './conversation';

const failed = { runFailure: { inputs: [], reason: 'model_error', taskId: 3 } };

const user = {
  conversationId: 1,
  data: { text: 'foo' },
  id: 1,
  kind: 'lab.message',
  model: [{ content: 'foo', role: 'user', timestamp: 0 }],
};

const reply = {
  conversationId: 1,
  id: 2,
  kind: 'pi.assistant',
  model: [
    {
      content: [{ text: 'bar', type: 'text' }],
      role: 'assistant',
      timestamp: 0,
    },
  ],
};

function mark() {
  return document
    .querySelector('[role=alert] [data-slot=live-mark]')
    ?.getAttribute('data-state');
}

function live(state: object) {
  FakeEventSource.current?.emit('ops', [['s', ['docs', 'pi.live'], state]]);
}

async function openChat(entries: unknown[]) {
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

  const { client, screen } = await renderWithQuery(
    <RouterProvider router={router} />
  );

  await expect.poll(() => FakeEventSource.current).toBeDefined();

  FakeEventSource.current?.emit('value', {
    conversation: { id: 1 },
    docs: { 'pi.live': { run: {} } },
    entries,
  });

  return { client, fetch, screen };
}

async function failTwice(entries: unknown[]) {
  const { screen } = await openChat(entries);

  const send = screen.getByRole('button', { name: 'Send' });

  await expect.element(send).not.toBeInTheDocument();

  live({});

  await expect.element(send).toBeInTheDocument();

  const seen = [];

  for (const _ of [1, 2]) {
    live({ run: {} });

    await expect.element(send).not.toBeInTheDocument();

    live(failed);

    await expect.element(screen.getByRole('alert')).toBeVisible();

    seen.push(mark());
  }

  await screen.unmount();

  return seen;
}

test('only the first failed run in a row slips, with or without a reply', async () => {
  expect([await failTwice([user, reply]), await failTwice([user])]).toEqual([
    ['error', 'broken'],
    ['error', 'broken'],
  ]);
});

async function ending(...entries: unknown[]) {
  const { screen } = await openChat([user, ...entries]);

  live({});

  const alert = screen.getByRole('alert');

  await expect.element(alert).toBeVisible();

  const text = alert.element().textContent;

  await screen.unmount();

  return text;
}

test('an answer that stops early without failing says why', async () => {
  const [message] = reply.model;

  expect([
    await ending({ ...reply, model: [{ ...message, stopReason: 'length' }] }),
    await ending(
      {
        ...reply,
        model: [
          {
            ...message,
            content: [
              {
                arguments: {},
                id: 'foo',
                name: 'plan_update',
                type: 'toolCall',
              },
            ],
          },
        ],
      },
      {
        conversationId: 1,
        id: 3,
        kind: 'pi.tool-result',
        model: [
          {
            content: [{ text: 'bar', type: 'text' }],
            isError: false,
            role: 'toolResult',
            timestamp: 0,
            toolCallId: 'foo',
            toolName: 'plan_update',
          },
        ],
      }
    ),
  ]).toEqual([
    'Couldn’t finish within the length limit for one answer · the partial answer is kept',
    'Couldn’t finish because this month’s limit was reached · 1 finished step is kept',
  ]);
});

test('a message that got no answer can be retried', async () => {
  const { fetch, screen } = await openChat([user]);

  live(failed);

  await screen.getByRole('button', { exact: true, name: 'Retry' }).click();

  await expect
    .poll(() =>
      fetch.mock.calls.flatMap(([input, init]) =>
        init?.method === 'POST' ? [requestUrl(input).pathname] : []
      )
    )
    .toContain('/api/conversations/1/retry');
});

test('a message left behind by a failed run can be sent', async () => {
  const { fetch, screen } = await openChat([user, reply]);

  FakeEventSource.current?.emit('ops', [
    [
      's',
      ['docs', 'pi.inbox'],
      { items: [{ content: 'foo', id: 4, mode: 'followUp' }] },
    ],
  ]);

  await expect.element(screen.getByText('Queued')).toBeVisible();

  live(failed);

  const transcript = screen.getByLabelText('Transcript');

  await expect
    .element(transcript)
    .toHaveTextContent(
      'foobarCouldn’t get an answer from the model · the partial answer is keptfooNot sentSend'
    );

  await transcript.getByRole('button', { name: 'Send' }).click();

  await expect
    .poll(() => fetchedPaths(fetch))
    .toContain('/api/conversations/1/retry');
});

test('retrying refreshes the chat lists', async () => {
  const { client, screen } = await openChat([user]);

  const list = ['conversations', 'foo'];

  const stale = () => client.getQueryState(list)?.isInvalidated;

  client.setQueryData(list, 'bar');

  live(failed);

  await expect.poll(stale).toBe(true);

  client.setQueryData(list, 'baz');

  await screen.getByRole('button', { exact: true, name: 'Retry' }).click();

  await expect.poll(stale).toBe(true);
});
