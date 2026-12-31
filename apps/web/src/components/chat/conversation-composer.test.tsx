import { Toaster } from '@/components/ui/sonner';
import {
  answering,
  called,
  emitChat,
  emitDoc,
  openChat,
  replied,
  said,
} from '@/test/chat';
import {
  requestUrl,
  sent,
  stubChat,
  stubFetch,
  stubRequestId,
} from '@/test/helpers';
import { expect, test } from 'vitest';
import '@/index.css';

import { Conversation } from './conversation';

function reply(id: number, label: string) {
  return replied(
    id,
    `\`\`\`card\nroot = Card([foo])\nfoo = Choices([Choice("${label}")])\n\`\`\``
  );
}

const question = replied(1, [
  called('baz', 'ask_user', { options: ['foo'], question: 'bar' }),
]);

test('typing while Lab asks a question answers it', async () => {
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

  const { screen } = await openChat();

  emitChat([question], answering);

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

  const { screen } = await openChat(
    <>
      <Conversation id={1} />
      <Toaster />
    </>
  );

  const composer = screen.getByRole('textbox', { name: 'Message' });

  emitChat([question], answering);

  await composer.fill('qux');
  await screen.getByRole('button', { name: 'Answer' }).click();

  await expect
    .element(screen.getByText('foo', { exact: true }).last())
    .toBeVisible();
  await expect.element(composer).toHaveValue('qux');

  emitDoc('live', {});

  await screen.getByRole('button', { name: 'Send' }).last().click();

  await expect
    .element(screen.getByText('bar', { exact: true }).last())
    .toBeVisible();
  await expect.element(composer).toHaveValue('qux');
});

test('choosing from the latest reply sends it as a message and keeps the draft', async () => {
  const fetch = stubChat();

  const { screen } = await openChat();

  emitChat([reply(1, 'foo'), said(2, 'bar'), reply(3, 'baz')]);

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

  const { screen } = await openChat();

  emitChat([]);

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

  const { screen } = await openChat(<Conversation id={3} />);

  emitChat([], { conversation: { id: 3 } });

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

  const { screen } = await openChat(<Conversation id={2} />);

  emitChat([], { conversation: { id: 2 }, ...answering });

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
