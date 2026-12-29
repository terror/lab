import '@/index.css';
import { createQueryClient } from '@/lib/data/query-client';
import {
  FakeEventSource,
  renderWithRouter,
  sent,
  stubChat,
  stubFetch,
  stubRequestId,
} from '@/test/helpers';
import * as trace from '@/test/trace';
import { defaultPreferences } from '@lab/protocol/preferences';
import { expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';

import { Conversation } from './conversation';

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

function live(state: object) {
  FakeEventSource.current?.emit('ops', [['s', ['docs', 'pi.live'], state]]);
}

async function openChat(entries: unknown[], shared?: object) {
  stubChat({ shared });

  const { screen } = await renderWithRouter(() => <Conversation id={1} />);

  await expect.poll(() => FakeEventSource.current).toBeDefined();

  FakeEventSource.current?.emit('value', {
    conversation: { id: 1 },
    docs: { 'pi.live': { run: {} } },
    entries,
  });

  return screen;
}

async function ending(...entries: unknown[]) {
  const screen = await openChat([user, ...entries]);

  live({});

  const alert = screen.getByRole('alert');

  await expect.element(alert).toBeVisible();

  const text = alert.element().textContent;

  await screen.unmount();

  return text;
}

test('a chat moves to the computer you pick', async () => {
  vi.stubGlobal('EventSource', FakeEventSource);

  const chat = { computer: 'cloud', forks: [], id: 1, owned: true };

  const fetch = stubFetch(({ pathname }, init) => {
    if (init?.method === 'PATCH') {
      chat.computer = 'mac';

      return new Response(null, { status: 204 });
    }

    const replies: Record<string, object> = {
      '/api/computer/places': {
        cloud: true,
        mac: { connected: true, folder: '/foo', name: 'bar' },
      },
      '/api/conversations/1': chat,
    };

    return Response.json(replies[pathname] ?? { default: null, models: [] });
  });

  const { screen } = await renderWithRouter(() => <Conversation id={1} />);

  await expect.poll(() => FakeEventSource.current).toBeDefined();

  FakeEventSource.current?.emit('value', {
    conversation: { id: 1 },
    docs: { 'pi.live': {} },
    entries: [user, reply],
  });

  await screen.getByRole('button', { name: 'Computer: Cloud' }).click();
  await screen.getByRole('menuitemradio', { name: /^Your Mac/ }).click();

  await expect
    .element(screen.getByRole('button', { name: 'Computer: Your Mac' }))
    .toBeVisible();

  expect(sent(fetch, 'PATCH')).toEqual([
    ['PATCH', '/api/conversations/1', '{"computer":"mac"}'],
  ]);
});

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

test('a stopped turn ends in place with its status above what to do next', async () => {
  const screen = await openChat([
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
    actions: ['Retry'],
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

  const client = createQueryClient();

  client.setDefaultOptions({
    queries: { ...client.getDefaultOptions().queries, retryDelay: 0 },
  });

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
    ...(await renderWithRouter(() => <Conversation id={1} />, { client })),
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

test('a shared chat names people once and says who Lab answers', async () => {
  const author = { id: 'baz', name: 'baz bob' };

  const said = (id: number, asked: boolean, text: string) => ({
    ...user,
    data: { asked, author, text },
    id,
  });

  const screen = await openChat(
    [
      said(1, false, 'foo @baz'),
      said(2, true, '@Lab qux'),
      { ...reply, id: 3 },
    ],
    { owner: null, people: [{ ...author, image: null }] }
  );

  await expect.element(screen.getByText('bar', { exact: true })).toBeVisible();

  expect(
    [...screen.container.querySelectorAll('[data-slot=message]')].map(
      (message) => ({
        faces: message.querySelectorAll('[data-slot=avatar]').length,
        mention: message.querySelector('[data-slot=mention]')?.textContent,
        named: message.querySelectorAll('time').length,
        text: message.textContent.replace(
          message.querySelector('time')?.textContent ?? '',
          ''
        ),
      })
    )
  ).toEqual([
    { faces: 1, mention: '@baz', named: 1, text: 'Bbazfoo @baz' },
    { faces: 0, mention: '@Lab', named: 0, text: 'baz bob@Lab qux' },
    { faces: 0, mention: undefined, named: 0, text: 'Lab answering bazbar' },
  ]);
});

test('Lab can be asked about a message that didn’t ask it', async () => {
  const author = { id: 'baz', name: 'baz' };

  const screen = await openChat(
    [
      { ...user, data: { asked: true, author, text: '@Lab foo' } },
      { ...user, data: { asked: false, author, text: '> bar\n\nqux' }, id: 2 },
    ],
    { owner: null, people: [{ ...author, image: null }] }
  );

  const requestId = stubRequestId();

  await screen
    .getByLabelText('Transcript')
    .getByRole('button', { name: 'Ask Lab' })
    .click();

  await expect
    .poll(() =>
      sent(vi.mocked(fetch), 'POST').filter(
        (request) => request[1] === '/api/conversations/1/messages'
      )
    )
    .toEqual([
      [
        'POST',
        '/api/conversations/1/messages',
        JSON.stringify({
          attachments: [],
          content: '> qux\n\n@Lab',
          requestId,
          steer: false,
        }),
      ],
    ]);
});

test('a reply opens the trace of its own run', async () => {
  await page.viewport(1280, 800);

  vi.stubGlobal('EventSource', FakeEventSource);

  const replies: Record<string, object> = {
    '/api/conversations/1': { forks: [], id: 1, owned: true },
    '/api/conversations/1/trace': {
      steps: [
        trace.message(1),
        trace.model(2),
        trace.message(3),
        trace.model(4),
      ],
    },
    '/api/preferences': {
      preferences: { ...defaultPreferences, developerMode: true },
    },
  };

  stubFetch(({ pathname }) =>
    Response.json(replies[pathname] ?? { default: null, models: [] })
  );

  const { screen } = await renderWithRouter(() => <Conversation id={1} />);

  await expect.poll(() => FakeEventSource.current).toBeDefined();

  FakeEventSource.current?.emit('value', {
    conversation: { id: 1 },
    docs: { 'pi.live': {} },
    entries: [user, reply, { ...user, id: 3 }, { ...reply, id: 4 }],
  });

  await screen.getByRole('button', { name: 'More' }).last().click();
  await screen.getByRole('menuitem', { name: 'View trace' }).click();

  await expect
    .element(screen.getByText('1 turn · 2 steps · 1.5s · $1.00'))
    .toBeVisible();

  await screen.getByRole('button', { name: 'Show whole chat' }).click();

  await expect
    .element(screen.getByText('2 turns · 4 steps · 3.0s · $2.00'))
    .toBeVisible();
});
