import {
  called,
  emitChat,
  openChat,
  replied,
  returned,
  answering,
  said,
} from '@/test/chat';
import { stubChat } from '@/test/helpers';
import { expect, test } from 'vitest';
import '@/index.css';

import { Conversation } from './conversation';

const now = Date.now();

const page = called('a', 'web_fetch', { url: 'https://foo.com' });

const asked = said(1, 'foo', {
  model: [{ content: 'foo', role: 'user', timestamp: now }],
});

const read = returned(3, page, 'baz', { timestamp: now + 12_000 });

const asking = replied(
  4,
  [called('b', 'ask_user', { options: ['qux'], question: 'Which one?' })],
  { durationMs: 1, timestamp: now + 12_000 }
);

function reading(durationMs: number) {
  const long = Array.from({ length: 60 }, () => 'bar').join('\n\n');

  return replied(2, [{ text: long, type: 'text' }, page], {
    durationMs,
    timestamp: now,
  });
}

test('the run line docks on the composer when it is out of view or a question is, and the finished run hops where it is seen', async () => {
  stubChat({ running: true });

  const { screen } = await openChat(
    <div className='flex h-96 flex-col'>
      <Conversation id={1} />
    </div>
  );

  const tab = () =>
    screen.container.querySelector('[data-slot=run-tab]')?.textContent;

  const viewport = () =>
    screen.container.querySelector('[data-slot=message-scroller-viewport]');

  emitChat([asked, reading(1)], answering);

  await expect.element(screen.getByText('Reading a page')).toBeVisible();

  viewport()?.scrollTo(0, 100_000);

  await expect.poll(tab).toBe('Show what Lab is doing: Reading a page');

  await screen.getByRole('button', { name: /^Show what Lab is doing/ }).click();

  await expect.poll(tab).toBe(undefined);

  emitChat([asked, reading(1), read, asking], answering);

  await expect.poll(tab).toBe('Needs you·Which one?');

  viewport()?.scrollTo(0, 100_000);

  await expect.poll(tab).toBe(undefined);

  viewport()?.scrollTo(0, 0);

  await expect.poll(tab).toBe('Needs you·Which one?');

  emitChat([asked, reading(12_000), read]);

  await expect
    .poll(() =>
      screen.container
        .querySelector('[data-slot=run-line] [data-slot=live-mark]')
        ?.getAttribute('data-state')
    )
    .toBe('done');

  expect(tab()).toBe(undefined);
});
