import '@/index.css';
import { chatKeys } from '@/lib/data/conversations';
import {
  emitChat,
  emitDoc,
  openChat,
  replied,
  answering,
  said,
} from '@/test/chat';
import { sentPaths, stubChat } from '@/test/helpers';
import { expect, test } from 'vitest';

const failed = { runFailure: { inputs: [], reason: 'model_error', taskId: 3 } };

const user = said(1, 'foo');

const reply = replied(2, 'bar');

function mark() {
  return document
    .querySelector('[role=alert] [data-slot=live-mark]')
    ?.getAttribute('data-state');
}

async function open(entries: object[]) {
  const fetch = stubChat();

  const { client, screen } = await openChat();

  emitChat(entries, answering);

  return { client, fetch, screen };
}

async function failTwice(entries: object[]) {
  const { screen } = await open(entries);

  const send = screen.getByRole('button', { name: 'Send' });

  await expect.element(send).not.toBeInTheDocument();

  emitDoc('live', {});

  await expect.element(send).toBeInTheDocument();

  const seen = [];

  for (const _ of [1, 2]) {
    emitDoc('live', { run: {} });

    await expect.element(send).not.toBeInTheDocument();

    emitDoc('live', failed);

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
  const { fetch, screen } = await open([user]);

  emitDoc('live', failed);

  await screen.getByRole('button', { exact: true, name: 'Retry' }).click();

  await expect
    .poll(() => sentPaths(fetch, 'POST'))
    .toContain('/api/conversations/1/retry');
});

test('retrying refreshes the chat lists', async () => {
  const { client, screen } = await open([user]);

  const list = [...chatKeys.lists, 'foo'];

  const stale = () => client.getQueryState(list)?.isInvalidated;

  client.setQueryData(list, 'bar');

  emitDoc('live', failed);

  await expect.poll(stale).toBe(true);

  client.setQueryData(list, 'baz');

  await screen.getByRole('button', { exact: true, name: 'Retry' }).click();

  await expect.poll(stale).toBe(true);
});
