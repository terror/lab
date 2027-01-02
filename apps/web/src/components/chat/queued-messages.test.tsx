import '@/index.css';
import {
  emitChat,
  emitDoc,
  openChat,
  replied,
  answering,
  said,
} from '@/test/chat';
import { fetchedPaths, sentPaths, stubChat } from '@/test/helpers';
import { expect, test } from 'vitest';

const failed = {
  runFailure: { detail: '404', inputs: [], reason: 'model_error', taskId: 3 },
};

const user = said(1, 'foo');

const reply = replied(2, 'bar');

function queue(...ids: number[]) {
  emitDoc('inbox', {
    items: ids.map((id) => ({ content: 'foo', id, mode: 'followUp' })),
  });
}

async function open(entries: object[]) {
  const fetch = stubChat();

  const { screen } = await openChat();

  emitChat(entries, answering);

  return { fetch, screen };
}

test('a message left behind by a failed run can be sent', async () => {
  const { fetch, screen } = await open([user, reply]);

  queue(4);

  await expect.element(screen.getByText('Queued')).toBeVisible();

  emitDoc('live', failed);

  const transcript = screen.getByLabelText('Transcript');

  await expect
    .poll(() => transcript.element().textContent)
    .toMatch(
      /^foo.+barCouldn’t answer because this model isn’t available · the partial answer is keptRetryfoo.*Not sentSend$/
    );

  await transcript.getByRole('button', { name: 'Send' }).click();

  await expect
    .poll(() => fetchedPaths(fetch))
    .toContain('/api/conversations/1/retry');
});

test('what others write shows as sent, and what they ask can’t be canceled', async () => {
  const { screen } = await open([user, reply]);

  const data = { author: { id: 'baz', name: 'qux' } };

  emitDoc('inbox', {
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
  });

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
  const { screen } = await open([user, reply]);

  const data = { asked: true, author: { id: 'baz', name: 'qux' }, text: 'one' };

  emitDoc('inbox', {
    items: [
      {
        content: 'one',
        entry: { data, kind: 'lab.message' },
        id: 4,
        mode: 'steer',
      },
    ],
  });

  await expect.element(screen.getByText('Steering')).toBeVisible();

  expect(screen.getByText('Lab will answer qux next').query()).toBeNull();
});

test('each queued message can only be canceled once', async () => {
  const { fetch, screen } = await open([user, reply]);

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
