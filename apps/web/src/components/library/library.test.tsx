import { fetchedPaths, renderWithRouter, stubFetch } from '@/test/helpers';
import { expect, test, vi } from 'vitest';
import { userEvent } from 'vitest/browser';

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

function libraryFile(id: number, name: string) {
  return {
    conversation: { id: 1, title: 'foo' },
    createdAt: new Date(0).toISOString(),
    id,
    kind: 'file',
    name,
    size: 1,
    upload: null,
  };
}

test('a link opens its file on any page, or the library when it is gone', async () => {
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      disconnect = vi.fn();
      observe = vi.fn();
    }
  );

  stubFetch(({ pathname, searchParams }) => {
    if (pathname === '/api/library/2') {
      return new Response('baz');
    }

    return Response.json(
      searchParams.has('cursor')
        ? { apps: [], items: [libraryFile(2, 'bar')], next: null }
        : { apps: [], items: [libraryFile(3, 'qux')], next: 'foo' }
    );
  });

  const found = await renderWithRouter(Library, { path: '/library?item=2' });

  await expect
    .element(found.screen.getByRole('dialog', { name: 'bar' }))
    .toBeVisible();

  await found.screen.unmount();

  const { router } = await renderWithRouter(Library, {
    path: '/library?item=4',
  });

  await expect.poll(() => router.state.location.href).toBe('/library');
});

test('the filter, search and open file are kept in the address', async () => {
  const fetch = stubFetch(({ pathname }) =>
    pathname === '/api/library/2'
      ? new Response('baz')
      : Response.json({
          apps: [],
          items: [libraryFile(2, 'bar')],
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

test('going back closes an open file, and closing it leaves nothing to go back to', async () => {
  stubFetch(({ pathname }) =>
    /^\/api\/library\/\d/.test(pathname)
      ? new Response('baz')
      : Response.json({
          apps: [],
          items: [libraryFile(2, 'bar'), libraryFile(1, 'qux')],
          next: null,
        })
  );

  const { router, screen } = await renderWithRouter(Library, { path: '/foo' });

  await router.navigate({ to: '/library' });

  const file = screen.getByRole('button', { name: 'bar' });
  const dialog = screen.getByRole('dialog', { name: 'bar' });

  await file.click();
  await expect.element(dialog).toBeVisible();
  await userEvent.keyboard('{ArrowRight}');

  await expect
    .element(screen.getByRole('dialog', { name: 'qux' }))
    .toBeVisible();

  router.history.back();

  await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument();
  expect(router.state.location.href).toBe('/library');

  await file.click();
  await expect.element(dialog).toBeVisible();
  await screen.getByRole('button', { name: 'Close' }).click();
  await expect.element(dialog).not.toBeInTheDocument();

  router.history.back();

  await expect.poll(() => router.state.location.href).toBe('/foo');
});
