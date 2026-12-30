import { renderSidebar } from '@/test/sidebar';
import { expect, test } from 'vitest';

test('shared chats are listed and a new one starts with the people chosen', async () => {
  const { router, screen } = await renderSidebar({
    people: [{ id: 'qux', image: null, name: 'qux' }],
    shared: [
      {
        activity: 'idle',
        id: 3,
        owned: false,
        running: false,
        title: 'corge',
        unread: false,
        waiting: false,
      },
    ],
  });

  await expect
    .element(screen.getByRole('link', { name: 'corge' }))
    .toBeVisible();

  await screen.getByRole('button', { name: 'New shared chat' }).click();

  const dialog = screen.getByRole('dialog').element();

  await expect
    .element(screen.getByRole('button', { name: 'Continue' }))
    .toBeDisabled();

  await screen.getByRole('checkbox', { name: 'qux' }).click();
  await screen.getByRole('button', { name: 'Continue' }).click();

  await expect
    .poll(() => router.state.location.href)
    .toBe('/?people=%5B%22qux%22%5D');
  await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument();

  expect(dialog.querySelector('h2')?.textContent).toBe('New shared chat');
});
