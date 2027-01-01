import { loadMarkdown } from '@/components/markdown/load-markdown';
import { renderWithRouter } from '@/test/helpers';
import { expect, test, vi } from 'vitest';

import { Docs } from './docs';
import { docs } from './pages';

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

test('the contents lead to every page', async () => {
  const { screen } = await renderWithRouter(() => <Docs path='' />);

  const links = screen.container.querySelectorAll('main li a');

  expect(new Set([...links].map((link) => link.getAttribute('href')))).toEqual(
    new Set(
      docs.sections.flatMap(({ pages }) =>
        pages.map(({ path }) => `/docs/${path}`)
      )
    )
  );
});

test('searching leads to the part of a page that answers', async () => {
  const { router, screen } = await renderWithRouter(() => <Docs path='' />);

  await screen.getByRole('button', { name: 'Search' }).click();
  await screen.getByRole('combobox').fill('forgets password');

  await screen
    .getByRole('option', { name: /^When someone forgets their password/ })
    .click();

  await expect
    .poll(() => router.state.location.href)
    .toBe('/docs/running/people#when-someone-forgets-their-password');
});
