import '@/index.css';
import {
  FakeEventSource,
  fetchedPaths,
  renderWithRouter,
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
