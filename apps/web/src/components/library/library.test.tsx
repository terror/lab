import { fetchedPaths, renderWithRouter, stubFetch } from '@/test/helpers';
import { expect, test } from 'vitest';

import { Library } from './library';

test('a search with no matches offers to show everything', async () => {
  stubFetch(() => Response.json({ apps: [], items: [], next: null }));

  const { screen } = await renderWithRouter(Library);

  const search = screen.getByRole('textbox', { name: 'Search library' });

  await search.fill('foo');
  await screen.getByRole('button', { name: 'Show everything' }).click();

  await expect.element(search).toHaveValue('');
  await expect.element(screen.getByText('Empty shelves')).toBeVisible();
});

test('apps are shelved first and can be shown on their own', async () => {
  const apps = ['foo', 'bar', 'baz', 'qux', 'bob'].map((title, index) => ({
    artifactId: title,
    conversationId: index + 1,
    title,
    updatedAt: new Date(0).toISOString(),
  }));

  stubFetch(() => Response.json({ apps, items: [], next: null }));

  const { screen } = await renderWithRouter(Library);

  await expect
    .element(screen.getByRole('link', { name: 'foo' }))
    .toHaveAttribute('href', '/apps/1/foo');

  const before = screen.getByRole('link').elements().length;

  await screen.getByRole('button', { name: 'Show all' }).click();

  await expect.element(screen.getByRole('link', { name: 'bob' })).toBeVisible();

  expect([before, screen.getByRole('link').elements().length]).toEqual([4, 5]);
});

test('the filter, search and open file are kept in the address', async () => {
  const fetch = stubFetch(({ pathname }) =>
    pathname === '/api/library/2'
      ? new Response('baz')
      : Response.json({
          apps: [],
          items: [
            {
              conversation: { id: 1, title: 'foo' },
              createdAt: new Date(0).toISOString(),
              id: 2,
              kind: 'file',
              name: 'bar',
              size: 1,
              upload: null,
            },
          ],
          next: null,
        })
  );

  const { router, screen } = await renderWithRouter(Library, {
    path: '/library',
  });

  await screen.getByText('Files', { exact: true }).click();
  await screen.getByRole('textbox', { name: 'Search library' }).fill('bar');

  const href = () => router.state.location.href;

  await expect.poll(href).toBe('/library?filter=file&q=bar');

  await screen.getByRole('button', { name: 'bar' }).click();

  await expect.poll(href).toBe('/library?filter=file&q=bar&item=2');

  await screen.unmount();

  fetch.mockClear();

  const second = await renderWithRouter(Library, { path: href() });

  await expect
    .element(second.screen.getByRole('dialog', { name: 'bar' }))
    .toBeVisible();

  expect(
    fetchedPaths(fetch).filter((path) => path.startsWith('/api/library?'))
  ).toEqual(['/api/library?kind=file&search=bar']);
});
