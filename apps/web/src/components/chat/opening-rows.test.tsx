import '@/index.css';
import { emitChat, openChat, said } from '@/test/chat';
import { stubChat } from '@/test/helpers';
import { expect, onTestFinished, test } from 'vitest';

import { Conversation } from './conversation';

async function drawn(height: number) {
  stubChat();

  const { screen } = await openChat(
    <div className='flex flex-col' style={{ height }}>
      <Conversation id={1} />
    </div>
  );

  const counts = new Set<number>();

  const observer = new MutationObserver(() => {
    counts.add(screen.container.querySelectorAll('[data-message-id]').length);
  });

  observer.observe(screen.container, { childList: true, subtree: true });

  onTestFinished(() => observer.disconnect());

  emitChat(
    Array.from({ length: 20 }, (_, index) => said(index + 1, `foo ${index}`))
  );

  await expect.element(screen.getByText('foo 0')).toBeInTheDocument();
  await expect.element(screen.getByText('foo 19')).toBeInViewport();

  await screen.unmount();

  return [...counts].filter((count) => count > 0);
}

test('a long chat shows its last messages before the rest', async () => {
  expect(await drawn(400)).toEqual([6, 20]);
});

test('a chat whose last messages leave room shows the rest with them', async () => {
  expect(await drawn(1000)).toEqual([20]);
});
