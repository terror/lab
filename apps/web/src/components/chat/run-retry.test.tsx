import '@/index.css';
import { chatKeys } from '@/lib/data/conversations';
import {
  FakeEventSource,
  renderWithRouter,
  sentPaths,
  stubChat,
} from '@/test/helpers';
import { expect, test } from 'vitest';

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

test('a message that got no answer can be retried', async () => {
  const { fetch, screen } = await openChat([user]);

  live(failed);

  await screen.getByRole('button', { exact: true, name: 'Retry' }).click();

  await expect
    .poll(() => sentPaths(fetch, 'POST'))
    .toContain('/api/conversations/1/retry');
});

test('retrying refreshes the chat lists', async () => {
  const { client, screen } = await openChat([user]);

  const list = [...chatKeys.lists, 'foo'];

  const stale = () => client.getQueryState(list)?.isInvalidated;

  client.setQueryData(list, 'bar');

  live(failed);

  await expect.poll(stale).toBe(true);

  client.setQueryData(list, 'baz');

  await screen.getByRole('button', { exact: true, name: 'Retry' }).click();

  await expect.poll(stale).toBe(true);
});
