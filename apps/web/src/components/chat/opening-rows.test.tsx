import '@/index.css';
import { TestChat, emitChat, openChat, replied, said } from '@/test/chat';
import { stubChat } from '@/test/helpers';
import { expect, onTestFinished, test } from 'vitest';

async function drawn(height: number) {
  stubChat();

  const { screen } = await openChat(
    <div className='flex flex-col' style={{ height }}>
      <TestChat />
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

test('a task’s chat opens at the top of its latest answer', async () => {
  stubChat();

  const { screen } = await openChat(
    <div className='flex h-96 flex-col'>
      <TestChat />
    </div>
  );

  const scheduled = { run: 1, task: 1 };

  emitChat([
    said(1, 'foo', { data: { scheduled, text: 'foo' } }),
    replied(2, 'bar'),
    said(3, 'foo', { data: { scheduled, text: 'foo' } }),
    replied(4, `baz\n\n${'qux\n\n'.repeat(60)}`),
  ]);

  await expect.element(screen.getByText('baz')).toBeInViewport();
  await expect.element(screen.getByText('bar')).not.toBeInViewport();
});
