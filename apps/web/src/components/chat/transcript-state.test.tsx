import { emitChat, openChat, said } from '@/test/chat';
import { renderHookWithQuery, stubFetch } from '@/test/helpers';
import type {
  ConversationRecord,
  TranscriptItem,
} from '@earendil-works/pi-durable';
import { expect, test, vi } from 'vitest';
import '@/index.css';

import { Conversation } from './conversation';
import { useTranscript } from './transcript-state';

function messages(from: number, count: number) {
  return Array.from({ length: count }, (_, index) =>
    said(from + index, `foo ${from + index}`)
  );
}

test('loading earlier messages leaves the ones on screen where they are', async () => {
  const page = Promise.withResolvers<Response>();

  stubFetch(({ pathname }) =>
    pathname.endsWith('/entries') ? page.promise : Response.json({ models: [] })
  );

  const { screen } = await openChat(
    <div className='flex h-100 flex-col'>
      <Conversation id={1} />
    </div>
  );

  emitChat(messages(51, 20), { before: 50 });

  const message = screen.getByText('foo 52');

  await expect.element(message).toBeInTheDocument();

  const viewport = screen.getByRole('region', { name: 'Transcript' }).element();

  viewport.dispatchEvent(new WheelEvent('wheel', { bubbles: true }));
  viewport.scrollTop = 0;

  await expect.element(message).toBeInViewport();

  const top = () => Math.round(message.element().getBoundingClientRect().top);

  const before = top();

  page.resolve(Response.json({ items: messages(11, 40).toReversed() }));

  await expect.element(screen.getByText('foo 11')).toBeInTheDocument();
  await expect.poll(top).toBe(before);
});

test('an update without new messages keeps the ones already worked out', async () => {
  const conversation = { id: 1 } as unknown as ConversationRecord;

  const items: TranscriptItem[] = [];

  const { rerender, result } = await renderHookWithQuery(() =>
    useTranscript(
      1,
      {
        fillGap: vi.fn(),
        loadEarlier: vi.fn(),
        loadTo: vi.fn(),
        plan: undefined,
        pulse: {
          at: 0,
          open: true,
          run: { began: 0, fresh: false, kind: 'idle' },
        },
        view: { conversation, docs: {}, items },
      },
      { current: null }
    )
  );

  const before = result.current.items;

  await rerender();

  expect(result.current.items).toBe(before);
});
