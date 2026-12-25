import { readStored, writeStored } from '@/lib/storage';
import { fetchedPaths, renderWithRouter, stubFetch } from '@/test/helpers';
import { expect, test, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { z } from 'zod';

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

test('a saved file that is not a pdf opens as text', async () => {
  stubFetch(({ pathname }) => {
    if (pathname === '/api/library/1') {
      return new Response('foo,bar');
    }

    return Response.json({
      apps: [],
      items: [
        {
          conversation: { id: 2, title: 'baz' },
          createdAt: new Date(0).toISOString(),
          id: 1,
          kind: 'file',
          mimeType: 'text/plain',
          name: 'foo.csv',
          preview: 'foo,bar',
          size: 7,
          upload: { id: 'qux', mimeType: 'text/csv', thumbnail: false },
        },
      ],
      next: null,
    });
  });

  const { screen } = await renderWithRouter(Library);

  await screen.getByRole('button', { name: 'foo.csv' }).click();

  await expect
    .element(screen.getByRole('dialog').getByText('foo,bar'))
    .toBeVisible();
});

test('a visit to the Library marks everything before it as seen', async ({
  onTestFinished,
}) => {
  onTestFinished(() => {
    vi.useRealTimers();
  });

  vi.useFakeTimers({ now: new Date('2026-01-02T00:00:00Z'), toFake: ['Date'] });

  writeStored('library-seen', '2026-01-01T00:00:00.000Z');

  stubFetch(() => Response.json({ apps: [], items: [], next: null }));

  await renderWithRouter(Library);

  await expect
    .poll(() => readStored('library-seen', z.string(), ''))
    .toBe('2026-01-02T00:00:00.000Z');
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

test('a closed viewer stays closed when the next page arrives', async () => {
  const item = {
    conversation: { id: 1, title: 'foo' },
    createdAt: new Date(0).toISOString(),
    kind: 'file',
    size: 1,
    upload: null,
  };

  const held = Promise.withResolvers<void>();

  stubFetch(async ({ pathname, searchParams }) => {
    if (pathname !== '/api/library') {
      return Response.json({ apps: [] });
    }

    if (!searchParams.has('cursor')) {
      return Response.json({
        items: [{ ...item, id: 2, name: 'bar' }],
        next: 'baz',
      });
    }

    await held.promise;

    return Response.json({
      items: [{ ...item, id: 3, name: 'qux' }],
      next: null,
    });
  });

  const { screen } = await renderWithRouter(Library);

  await screen.getByRole('button', { name: 'bar' }).click();
  await screen.getByRole('button', { name: 'Next' }).click();
  await screen.getByRole('button', { name: 'Close' }).click();

  held.resolve();

  await expect
    .element(screen.getByRole('button', { name: 'qux' }))
    .toBeVisible();
  await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument();
});

test('arrow keys still step back from the last image', async () => {
  const image = {
    conversation: { id: 1, title: 'foo' },
    createdAt: new Date(0).toISOString(),
    kind: 'image',
    size: 1,
    upload: null,
  };

  stubFetch(() =>
    Response.json({
      apps: [],
      items: [
        { ...image, id: 2, name: 'bar' },
        { ...image, id: 3, name: 'baz' },
      ],
      next: null,
    })
  );

  const { screen } = await renderWithRouter(Library);

  await screen.getByRole('button', { name: 'bar' }).click();
  await screen.getByRole('button', { name: 'Next' }).click();

  await expect
    .element(screen.getByRole('dialog', { name: 'baz' }))
    .toBeVisible();

  await userEvent.keyboard('{ArrowLeft}');

  await expect
    .element(screen.getByRole('dialog', { name: 'bar' }))
    .toBeVisible();
});
