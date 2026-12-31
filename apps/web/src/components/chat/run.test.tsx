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

function fetching(id: string) {
  return called(id, 'web_fetch', { url: 'https://foo.com' });
}

function box(element: Element | null | undefined) {
  const rect = element?.getBoundingClientRect();

  return rect && [Math.round(rect.top), Math.round(rect.height)];
}

test('a run’s line heads its reply from the first moment and becomes the receipt without moving anything', async () => {
  stubChat({ running: true });

  const { screen } = await openChat();

  const line = () => screen.container.querySelector('[data-slot=run-line]');

  emitChat([said(1, 'foo')], answering);

  await expect.poll(line).not.toBeNull();

  const pending = box(line());

  const [first, second] = [fetching('a'), fetching('b')];

  const work = [
    said(1, 'foo'),
    replied(2, [first, second], { durationMs: 1 }),
    returned(3, first, 'bar', { timestamp: 12_000 }),
    returned(4, second, 'bar', { timestamp: 12_000 }),
    replied(5, 'baz', { durationMs: 1, timestamp: 12_000 }),
  ];

  emitChat(work, answering);

  await expect.element(screen.getByText('baz')).toBeVisible();

  const answer = () => box(screen.getByText('baz').element());

  const live = [box(line()), answer()];

  emitChat(work);

  await expect.element(screen.getByText('Worked for 12s')).toBeVisible();

  expect({
    line: [pending, live[0], box(line())],
    moved: [live[1], answer()],
  }).toEqual({
    line: [pending, pending, pending],
    moved: [live[1], live[1]],
  });
});
