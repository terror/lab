import { renderSidebar } from '@/test/sidebar';
import { expect, test } from 'vitest';

test('hiding a section folds its list away', async () => {
  const { screen } = await renderSidebar();

  const projects = screen.getByRole('navigation', {
    includeHidden: true,
    name: 'Projects',
  });

  await screen.getByRole('button', { name: 'Hide projects' }).click();

  await expect.element(projects).not.toBeVisible();

  const show = screen.getByRole('button', { name: 'Show projects' });

  await expect.element(show).toHaveAttribute('aria-expanded', 'false');

  await show.click();

  await expect.element(projects).toBeVisible();
});
