import { Toaster } from '@/components/ui/sonner';
import {
  FakeEventSource,
  renderWithRouter,
  requestUrl,
  sent,
  stubChat,
  stubFetch,
  stubRequestId,
} from '@/test/helpers';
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

const question = {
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
};

function emit(live: object) {
  FakeEventSource.current?.emit('value', {
    conversation: { id: 1 },
    docs: { 'pi.live': live },
    entries: [question],
  });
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

  const { screen } = await renderWithRouter(() => <Conversation id={1} />);

  await expect.poll(() => FakeEventSource.current).toBeDefined();

  emit({ run: {} });

  const composer = screen.getByRole('textbox', { name: 'Message' });

  await composer.fill('qux');
  await screen.getByRole('button', { name: 'Answer' }).click();

  await expect.element(composer).toHaveValue('');

  expect(sent(fetch, 'POST')).toContainEqual([
    'POST',
    '/api/conversations/1/answers',
    JSON.stringify({ answer: 'qux', callId: 'baz' }),
  ]);
});

test('an answer or a message that fails says so and keeps what you typed', async () => {
  vi.stubGlobal('EventSource', FakeEventSource);

  const responses = [
    Response.json({ error: 'foo' }, { status: 409 }),
    Response.json({ error: 'bar' }, { status: 409 }),
  ];

  stubFetch(({ pathname }) => {
    if (/(answers|messages)$/.test(pathname)) {
      return responses.shift() ?? Response.error();
    }

    return Response.json(
      pathname === '/api/conversations/1'
        ? { forks: [], id: 1, projectId: null, running: true }
        : { default: null, models: [] }
    );
  });

  const { screen } = await renderWithRouter(() => (
    <>
      <Conversation id={1} />
      <Toaster />
    </>
  ));

  await expect.poll(() => FakeEventSource.current).toBeDefined();

  const composer = screen.getByRole('textbox', { name: 'Message' });

  emit({ run: {} });

  await composer.fill('qux');
  await screen.getByRole('button', { name: 'Answer' }).click();

  await expect
    .element(screen.getByText('foo', { exact: true }).last())
    .toBeVisible();
  await expect.element(composer).toHaveValue('qux');

  emit({});

  await screen.getByRole('button', { name: 'Send' }).last().click();

  await expect
    .element(screen.getByText('bar', { exact: true }).last())
    .toBeVisible();
  await expect.element(composer).toHaveValue('qux');
});

test('choosing from the latest reply sends it as a message and keeps the draft', async () => {
  const fetch = stubChat();

  const { screen } = await renderWithRouter(() => <Conversation id={1} />);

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

  const requestId = stubRequestId();

  const composer = screen.getByRole('textbox');

  await composer.fill('bob');

  await screen.getByRole('button', { exact: true, name: 'baz' }).click();

  const messages = () =>
    fetch.mock.calls.flatMap(([input, init]) =>
      requestUrl(input).pathname === '/api/conversations/1/messages'
        ? [init?.body]
        : []
    );

  await expect.poll(messages).toEqual([
    JSON.stringify({
      attachments: [],
      content: 'baz',
      requestId,
      steer: true,
    }),
  ]);
  await expect.element(composer).toHaveValue('bob');
});

test('a message waits for the model picked before it', async () => {
  vi.stubGlobal('EventSource', FakeEventSource);

  const changed = Promise.withResolvers<Response>();

  const fetch = stubFetch(({ pathname }) => {
    switch (pathname) {
      case '/api/conversations/1':
        return Response.json({
          forks: [],
          id: 1,
          projectId: null,
          running: false,
        });
      case '/api/conversations/1/model':
        return changed.promise;
      case '/api/models':
        return Response.json({
          default: null,
          models: ['foo', 'bar'].map((id) => ({
            contextWindow: 1,
            defaultLevel: 'off',
            id,
            input: ['text'],
            maker: 'baz',
            name: id,
            provider: 'baz',
            providerName: 'baz',
            thinkingLevels: ['off'],
          })),
        });
      default:
        return Response.json({});
    }
  });

  const { screen } = await renderWithRouter(() => <Conversation id={1} />);

  await expect.poll(() => FakeEventSource.current).toBeDefined();

  FakeEventSource.current?.emit('value', {
    conversation: { id: 1 },
    docs: { 'pi.live': {} },
    entries: [],
  });

  const messages = () =>
    sent(fetch, 'POST').filter(
      ([, path]) => path === '/api/conversations/1/messages'
    ).length;

  await screen.getByRole('button', { name: 'Model' }).click();
  await screen.getByRole('menuitemradio', { name: /bar/ }).click();
  await screen.getByRole('textbox', { name: 'Message' }).fill('qux');

  const send = screen.getByRole('button', { exact: true, name: 'Send' });

  await send.click();

  await expect.element(send).toBeDisabled();

  const waiting = messages();

  changed.resolve(new Response(null, { status: 204 }));

  await expect.poll(messages).toBe(1);

  expect(waiting).toBe(0);
});

test('sending a message posts it and empties the composer', async () => {
  vi.stubGlobal('EventSource', FakeEventSource);

  const messages: unknown[] = [];

  stubFetch(({ pathname }, init) => {
    if (pathname === '/api/conversations/3/messages') {
      messages.push(typeof init?.body === 'string' && JSON.parse(init.body));

      return new Response(null, { status: 202 });
    }

    return Response.json(
      pathname === '/api/conversations/3'
        ? { forks: [], id: 3, projectId: null, running: false }
        : { default: null, models: [] }
    );
  });

  const { screen } = await renderWithRouter(() => <Conversation id={3} />);

  await expect.poll(() => FakeEventSource.current).toBeDefined();

  FakeEventSource.current?.emit('value', {
    conversation: { id: 3 },
    docs: {},
    entries: [],
  });

  const message = screen.getByRole('textbox', { name: 'Message' });

  await message.fill('foo');
  await screen.getByRole('button', { name: 'Send' }).click();

  await expect.element(message).toHaveValue('');

  expect(messages).toEqual([
    {
      attachments: [],
      content: 'foo',
      requestId: expect.any(String),
      steer: true,
    },
  ]);
});

test('stopping puts queued messages back in the composer', async () => {
  vi.stubGlobal('EventSource', FakeEventSource);

  const aborted = Promise.withResolvers<Response>();

  const fetch = stubFetch(({ pathname }) => {
    if (pathname === '/api/conversations/2/abort') {
      return aborted.promise;
    }

    return Response.json(
      pathname === '/api/conversations/2'
        ? { forks: [], id: 2, projectId: null, running: true }
        : { default: null, models: [] }
    );
  });

  const { screen } = await renderWithRouter(() => <Conversation id={2} />);

  await expect.poll(() => FakeEventSource.current).toBeDefined();

  FakeEventSource.current?.emit('value', {
    conversation: { id: 2 },
    docs: {
      'pi.live': { run: {} },
    },
    entries: [],
  });

  await screen.getByRole('button', { name: 'Stop' }).click();
  await screen.getByRole('button', { name: 'Stop' }).click();

  aborted.resolve(
    Response.json({
      withdrawn: [
        {
          attachments: [{ name: 'bar.txt', text: 'baz', type: 'file' }],
          content: 'Use the “bob” skill.\n\nfoo',
        },
      ],
    })
  );

  await expect
    .element(screen.getByRole('textbox', { name: 'Message' }))
    .toHaveValue('foo');
  await expect
    .element(screen.getByRole('button', { name: 'Remove bar.txt' }))
    .toBeVisible();
  await expect
    .element(screen.getByRole('button', { name: 'Remove bob' }))
    .toBeVisible();

  expect(
    fetch.mock.calls.filter(
      ([input]) => requestUrl(input).pathname === '/api/conversations/2/abort'
    )
  ).toHaveLength(1);
});
