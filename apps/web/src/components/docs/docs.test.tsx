import { loadMarkdown } from '@/components/markdown/load-markdown';
import { renderWithRouter } from '@/test/helpers';
import { expect, test, vi } from 'vitest';

import { Docs } from './docs';

vi.mock('@/components/markdown/load-markdown', { spy: true });

test('a page shows its place while its text loads', async () => {
  vi.mocked(loadMarkdown).mockReturnValue(new Promise(() => undefined));

  const { screen } = await renderWithRouter(() => (
    <Docs path='start/install' />
  ));

  await expect
    .element(
      screen.getByRole('navigation').getByRole('link', { name: 'Install' })
    )
    .toBeVisible();

  expect(
    screen.container.querySelector('main [aria-busy=true]')
  ).not.toBeNull();
});
