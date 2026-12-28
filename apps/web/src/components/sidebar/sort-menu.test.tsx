import { listedChat } from '@/test/helpers';
import { renderSidebar } from '@/test/sidebar';
import { expect, test } from 'vitest';

test('the recents header sorts chats from a menu', async () => {
  const { screen } = await renderSidebar({
    recents: [listedChat(4, 'quux')],
  });

  const sort = screen.getByRole('button', { name: 'Sort chats' });

  await sort.hover();

  await expect
    .element(screen.getByRole('tooltip', { name: 'Sort chats' }))
    .toBeInTheDocument();

  await sort.click();

  await expect.element(screen.getByRole('menu')).toBeVisible();

  expect(
    screen
      .getByRole('menuitemradio')
      .elements()
      .map((item) => [item.textContent, item.getAttribute('aria-checked')])
  ).toEqual([
    ['Recent activity', 'true'],
    ['Date created', 'false'],
    ['Title', 'false'],
  ]);
});

test('a new sort keeps the chats listed until they load in that order', async () => {
  const { screen } = await renderSidebar({
    pending: 'sort',
    recents: [listedChat(4, 'quux')],
  });

  const chat = screen.getByRole('link', { name: 'quux' });

  await expect.element(chat).toBeVisible();

  await screen.getByRole('button', { name: 'Sort chats' }).click();
  await screen.getByRole('menuitemradio', { name: 'Title' }).click();

  await expect.element(screen.getByRole('menu')).not.toBeInTheDocument();
  await expect.element(chat).toBeVisible();
});
