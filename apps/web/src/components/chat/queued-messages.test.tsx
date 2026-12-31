import '@/index.css';
import {
  FakeEventSource,
  fetchedPaths,
  renderWithRouter,
  sentPaths,
  stubChat,
} from '@/test/helpers';
import { expect, test } from 'vitest';

import { Conversation } from './conversation';

const failed = {
  runFailure: { detail: '404', inputs: [], reason: 'model_error', taskId: 3 },
};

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

function queue(...ids: number[]) {
  FakeEventSource.current?.emit('ops', [
    [
      's',
      ['docs', 'pi.inbox'],
      { items: ids.map((id) => ({ content: 'foo', id, mode: 'followUp' })) },
    ],
  ]);
}

async function openChat(entries: unknown[]) {
  const fetch = stubChat();

  const { screen } = await renderWithRouter(() => <Conversation id={1} />);

  await expect.poll(() => FakeEventSource.current).toBeDefined();

  FakeEventSource.current?.emit('value', {
    conversation: { id: 1 },
    docs: { 'pi.live': { run: {} } },
    entries,
  });

  return { fetch, screen };
}

test('a message left behind by a failed run can be sent', async () => {
  const { fetch, screen } = await openChat([user, reply]);

  queue(4);

  await expect.element(screen.getByText('Queued')).toBeVisible();

  live(failed);

  const transcript = screen.getByLabelText('Transcript');

  await expect
    .element(transcript)
    .toHaveTextContent(
      'foobarCouldn’t answer because this model isn’t available · the partial answer is keptRetryfooNot sentSend'
    );

  await transcript.getByRole('button', { name: 'Send' }).click();

  await expect
    .poll(() => fetchedPaths(fetch))
    .toContain('/api/conversations/1/retry');
});

test('what others write shows as sent, and what they ask can’t be canceled', async () => {
  const { screen } = await openChat([user, reply]);

  const data = { author: { id: 'baz', name: 'qux' } };

  FakeEventSource.current?.emit('ops', [
    [
      's',
      ['docs', 'pi.inbox'],
      {
        items: [
          {
            entry: { data: { ...data, text: 'one' }, kind: 'lab.message' },
            id: 4,
            mode: 'write',
          },
          {
            content: 'two',
            entry: { data: { ...data, text: 'two' }, kind: 'lab.message' },
            id: 5,
            mode: 'followUp',
          },
          {
            content: 'three',
            entry: { data: { ...data, text: 'three' }, kind: 'lab.message' },
            id: 6,
            mode: 'followUp',
          },
        ],
      },
    ],
  ]);

  await expect.element(screen.getByText('three')).toBeVisible();

  expect({
    cancel: screen
      .getByRole('button', { name: 'Cancel queued message' })
      .query(),
    others: [
      ...screen.container.querySelectorAll('[data-slot=message]'),
    ].flatMap(({ textContent }) =>
      textContent.includes('qux') ? [textContent] : []
    ),
    next: screen.getByText('Lab will answer qux next').elements().length,
    queued: screen.getByText('Queued').elements().length,
  }).toEqual({
    cancel: null,
    next: 1,
    others: ['Qquxone', 'Qquxtwo', 'Qquxthree'],
    queued: 1,
  });
});

test('a message that steers the answer says so, even when it is next', async () => {
  const { screen } = await openChat([user, reply]);

  const data = { asked: true, author: { id: 'baz', name: 'qux' }, text: 'one' };

  FakeEventSource.current?.emit('ops', [
    [
      's',
      ['docs', 'pi.inbox'],
      {
        items: [
          {
            content: 'one',
            entry: { data, kind: 'lab.message' },
            id: 4,
            mode: 'steer',
          },
        ],
      },
    ],
  ]);

  await expect.element(screen.getByText('Steering')).toBeVisible();

  expect(screen.getByText('Lab will answer qux next').query()).toBeNull();
});

test('each queued message can only be canceled once', async () => {
  const { fetch, screen } = await openChat([user, reply]);

  queue(4, 5);

  const cancel = screen.getByRole('button', { name: 'Cancel queued message' });

  await cancel.first().click();
  await expect.poll(() => cancel.elements().length).toBe(1);
  await cancel.click();

  await expect.element(cancel).not.toBeInTheDocument();

  expect({
    canceled: sentPaths(fetch, 'DELETE'),
    queued: screen.getByText('Queued').elements().length,
  }).toEqual({
    canceled: [
      '/api/conversations/1/submissions/4',
      '/api/conversations/1/submissions/5',
    ],
    queued: 2,
  });
});
