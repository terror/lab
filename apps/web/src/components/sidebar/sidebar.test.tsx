import { emulateTouch } from '@/test/helpers';
import { renderSidebar } from '@/test/sidebar';
import { expect, test } from 'vitest';
import { page } from 'vitest/browser';

test('projects and recent chats scroll together', async () => {
  const { screen } = await renderSidebar();

  await expect.element(screen.getByText('bar')).toBeVisible();

  const scroller = (name: string) =>
    screen
      .getByRole('navigation', { name })
      .element()
      .closest('.overflow-y-auto');

  const [projects, chats] = ['Projects', 'Chats'].map(scroller);

  expect({ chats, projects: projects?.tagName }).toEqual({
    chats: projects,
    projects: 'DIV',
  });
});

async function middles(collapsed: boolean, names: string[]) {
  const { screen } = await renderSidebar({ collapsed });

  const found = names.map((name) => {
    const { height, top } = screen
      .getByRole('button', { exact: true, name })
      .or(screen.getByRole('link', { exact: true, name }))
      .last()
      .element()
      .getBoundingClientRect();

    return top + height / 2;
  });

  await screen.unmount();

  return found;
}

test('the top row lines up with the chat header, close to the rows below', async () => {
  await import('@/index.css');

  expect([
    await middles(false, ['Collapse sidebar', 'New chat']),
    await middles(true, ['Expand sidebar', 'Search', 'New chat']),
  ]).toEqual([
    [24, 74],
    [24, 68, 112],
  ]);
});

test('pages and projects in the sidebar are links', async () => {
  const { screen } = await renderSidebar();

  await expect
    .element(screen.getByRole('link', { name: 'Library' }))
    .toHaveAttribute('href', '/library');
  await expect
    .element(screen.getByRole('link', { name: 'foo', exact: true }))
    .toHaveAttribute('href', '/projects/7');
});

test('pages scroll with the chats on a phone', async () => {
  await import('@/index.css');

  await page.viewport(390, 800);
  await emulateTouch();

  const { screen } = await renderSidebar();

  const scroller = (element: Element | null): Element | null =>
    element && getComputedStyle(element).overflowY !== 'auto'
      ? scroller(element.parentElement)
      : element;

  const pages = scroller(
    screen.getByRole('link', { name: 'Library' }).element()
  );

  expect(pages).not.toBeNull();
  expect(
    scroller(screen.getByRole('navigation', { name: 'Chats' }).element())
  ).toBe(pages);
});
