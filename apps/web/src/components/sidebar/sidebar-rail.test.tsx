import { renderSidebar } from '@/test/sidebar';
import { expect, test } from 'vitest';

test('the collapsed rail shows the mark at work and a dot when a chat needs you', async () => {
  const { screen } = await renderSidebar({ collapsed: true });

  const mark = screen.getByRole('button', { name: 'Expand sidebar' });

  await expect
    .poll(() =>
      [...mark.element().querySelectorAll<HTMLElement>('[data-slot]')].map(
        ({ dataset }) => [dataset.slot, dataset.state ?? dataset.tone]
      )
    )
    .toEqual([
      ['live-mark', 'thinking'],
      ['dot', 'attention'],
    ]);
});

test('the collapsed rail hops once when a chat finishes in the background', async () => {
  const chats: unknown[] = [];

  const { client, screen } = await renderSidebar({ chats, collapsed: true });

  const mark = screen.getByRole('button', { name: 'Expand sidebar' });

  const state = () =>
    mark
      .element()
      .querySelector('[data-slot=live-mark]')
      ?.getAttribute('data-state');

  await expect.poll(state).toBe('thinking');

  chats.push({
    finishedAt: '2026-01-01T00:00:00.000Z',
    id: 3,
    preview: 'foo',
    scheduled: false,
    title: 'bar',
  });

  await client.invalidateQueries();

  await expect.poll(state).toBe('done');
  await expect.poll(state, { timeout: 3_000 }).toBe('thinking');
});

test('the collapsed rail says which page is open', async () => {
  const { screen } = await renderSidebar({ collapsed: true, path: '/' });

  await expect
    .element(screen.getByRole('link', { name: 'New chat' }))
    .toHaveAttribute('aria-current', 'page');
});
