import '@/index.css';
import {
  FakeEventSource,
  fetchedPaths,
  renderWithRouter,
  sentPaths,
  stubChat,
  stubFetch,
} from '@/test/helpers';
import { expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';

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

function queue() {
  FakeEventSource.current?.emit('ops', [
    [
      's',
      ['docs', 'pi.inbox'],
      { items: [{ content: 'foo', id: 4, mode: 'followUp' }] },
    ],
  ]);
}

async function openChat(entries: unknown[]) {
  const fetch = stubChat();

  const { client, screen } = await renderWithRouter(() => (
    <Conversation id={1} />
  ));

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
    .poll(() => sentPaths(fetch, 'POST'))
    .toContain('/api/conversations/1/retry');
});

test('a message left behind by a failed run can be sent', async () => {
  const { fetch, screen } = await openChat([user, reply]);

  queue();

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

test('a queued message can only be canceled once', async () => {
  const { screen } = await openChat([user, reply]);

  queue();

  const cancel = screen.getByRole('button', { name: 'Cancel queued message' });

  await cancel.click();

  await expect.element(cancel).not.toBeInTheDocument();
  await expect.element(screen.getByText('Queued')).toBeVisible();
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

test('a stopped turn ends in place with its status above what to do next', async () => {
  const { screen } = await openChat([
    user,
    {
      conversationId: 1,
      id: 2,
      kind: 'pi.assistant',
      model: [
        {
          content: [
            {
              arguments: { url: 'https://foo.com' },
              id: 'bar',
              name: 'web_fetch',
              type: 'toolCall',
            },
          ],
          role: 'assistant',
          timestamp: 0,
        },
      ],
    },
  ]);

  const shown = () =>
    screen.container.querySelector('[data-slot=message][data-align=start]');

  await expect.poll(shown).not.toBeNull();

  const top = shown()?.getBoundingClientRect().top;

  live({ runFailure: { inputs: [], reason: 'aborted', taskId: 3 } });

  await expect.element(screen.getByRole('alert')).toHaveTextContent('Stopped');

  expect({
    actions: [
      ...(shown()?.querySelectorAll('[data-slot=message-footer] button') ?? []),
    ].map((button) => button.getAttribute('aria-label')),
    status: shown()?.querySelector('[role=alert]')?.textContent,
    top: shown()?.getBoundingClientRect().top,
  }).toEqual({
    actions: ['Retry', 'Retry with another model'],
    status: 'Stopped',
    top,
  });
});

async function openShort(
  running: () => boolean,
  summary: Promise<void> = Promise.resolve(),
  served: (running: boolean) => void = () => undefined
) {
  vi.stubGlobal('EventSource', FakeEventSource);

  stubFetch(async ({ pathname }) => {
    if (pathname !== '/api/conversations/1') {
      return Response.json({ default: null, models: [] });
    }

    await summary;

    served(running());

    return Response.json({
      forks: [],
      id: 1,
      projectId: null,
      running: running(),
    });
  });

  const { screen } = await renderWithRouter(() => (
    <div className='flex h-96 flex-col'>
      <Conversation id={1} />
    </div>
  ));

  await expect.poll(() => FakeEventSource.current).toBeDefined();

  return screen;
}

test('a chat stays at its end while its last reply finishes loading', async () => {
  const screen = await openShort(() => false);

  FakeEventSource.current?.emit('value', {
    conversation: { id: 1 },
    docs: {},
    entries: [user, reply],
  });

  const transcript = screen.getByRole('region', { name: 'Transcript' });

  await expect.element(screen.getByText('bar')).toBeVisible();

  const message = screen.container.querySelector<HTMLElement>(
    '[data-slot=message][data-align=start]'
  );

  message?.style.setProperty('height', '2000px');

  await expect
    .poll(() => {
      const viewport = transcript.element();

      return viewport.scrollHeight - viewport.clientHeight - viewport.scrollTop;
    })
    .toBe(0);
});

test('a chat takes what you type before its messages load', async () => {
  const screen = await openShort(() => false);

  const message = screen.getByLabelText('Message');

  await message.fill('foo');

  await expect.element(message).toHaveValue('foo');
});

test('code in the last replies takes its real height right away', async () => {
  const screen = await openShort(() => false);

  FakeEventSource.current?.emit('value', {
    conversation: { id: 1 },
    docs: {},
    entries: [
      {
        ...reply,
        model: [
          {
            content: [{ text: '```\nfoo\n```', type: 'text' }],
            role: 'assistant',
            timestamp: 0,
          },
        ],
      },
    ],
  });

  await expect.element(screen.getByText('foo')).toBeVisible();

  const block = screen.container.querySelector('[data-streamdown=code-block]');

  expect(block && getComputedStyle(block).contentVisibility).toBe('visible');
});

test('a long reply stays in place when its turn ends', async () => {
  let running = true;

  const summary = Promise.withResolvers<void>();

  const ended = Promise.withResolvers<void>();

  const screen = await openShort(
    () => running,
    summary.promise,
    (value) => !value && ended.resolve()
  );

  FakeEventSource.current?.emit('value', {
    conversation: { id: 1 },
    docs: { 'pi.live': { run: {} } },
    entries: [user, reply],
  });

  const transcript = screen.getByRole('region', { name: 'Transcript' });

  await expect.element(screen.getByText('bar')).toBeVisible();

  const message = screen.container.querySelector<HTMLElement>(
    '[data-slot=message][data-align=start]'
  );

  message?.style.setProperty('height', '1000px');

  await new Promise((resolve) => setTimeout(resolve, 300));

  summary.resolve();

  await new Promise((resolve) => setTimeout(resolve, 300));

  message?.style.setProperty('height', '2000px');

  await new Promise((resolve) => setTimeout(resolve, 300));

  const top = transcript.element().scrollTop;

  running = false;

  FakeEventSource.current?.emit('ops', [['s', ['docs', 'pi.live'], {}]]);

  await ended.promise;

  await new Promise((resolve) => setTimeout(resolve, 100));

  expect(transcript.element().scrollTop).toBe(top);
});

async function openFrom(down: boolean) {
  await page.viewport(1024, 768);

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
  const { client, screen, server } = await openFrom(false);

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
  const { screen, server } = await openFrom(true);

  await expect
    .element(screen.getByText('Couldn’t load this chat'))
    .toBeInTheDocument();

  server.down = false;

  await screen.getByRole('button', { name: 'Retry' }).click();

  await expect
    .element(screen.getByRole('heading', { name: 'bar' }))
    .toBeInTheDocument();
});
