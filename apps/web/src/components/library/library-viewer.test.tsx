import '@/index.css';
import { emulateTouch, renderWithRouter, stubFetch } from '@/test/helpers';
import { QueryClient } from '@tanstack/react-query';
import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';

import { Library } from './library';

async function openFile(answer: () => Response) {
  stubFetch(({ pathname }) => {
    if (pathname === '/api/library/1') {
      return answer();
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

  const { screen } = await renderWithRouter(Library, {
    client: new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  });

  await screen.getByRole('button', { name: 'foo.csv' }).click();

  return screen.getByRole('dialog');
}

test('a saved file that is not a pdf opens as what it holds', async () => {
  const dialog = await openFile(() => new Response('foo,bar'));

  await expect
    .element(dialog.getByRole('columnheader', { name: 'bar' }))
    .toBeVisible();
});

test('a file saved without its text says it has no preview', async () => {
  const dialog = await openFile(() => new Response(''));

  await expect
    .element(
      dialog.getByText('This file has no preview. Download it to open it.')
    )
    .toBeVisible();
});

test('a file that can’t load can be tried again', async () => {
  const answers = [new Response('', { status: 500 }), new Response('bar')];

  const dialog = await openFile(() => answers.shift() ?? new Response('baz'));

  await dialog.getByRole('button', { name: 'Retry' }).click();

  await expect.element(dialog.getByText('bar', { exact: true })).toBeVisible();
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

test('an image shows its preview until the original has loaded', async () => {
  stubFetch(() =>
    Response.json({
      apps: [],
      items: [
        {
          conversation: { id: 1, title: 'foo' },
          createdAt: new Date(0).toISOString(),
          id: 2,
          kind: 'image',
          name: 'bar',
          size: 1,
          upload: null,
        },
      ],
      next: null,
    })
  );

  const { screen } = await renderWithRouter(Library);

  await screen.getByRole('button', { name: 'bar' }).click();

  const image = screen.getByRole('dialog').getByAltText('bar');

  const url = `${window.location.origin}/api/library/2`;

  await expect.element(image).toHaveAttribute('src', `${url}/thumbnail`);

  image
    .element()
    .parentElement?.querySelector('[hidden]')
    ?.dispatchEvent(new Event('load'));

  await expect.element(image).toHaveAttribute('src', url);
});

test('arrow keys meant for a diagram or a shortcut leave the open file alone', async () => {
  const file = {
    conversation: { id: 1, title: 'foo' },
    createdAt: new Date(0).toISOString(),
    kind: 'file',
    size: 1,
    upload: null,
  };

  stubFetch(({ pathname }) => {
    if (/^\/api\/library\/\d+$/.test(pathname)) {
      return new Response('```mermaid\nflowchart LR\n  foo --> bar\n```');
    }

    return Response.json({
      apps: [],
      items: [
        { ...file, id: 2, name: 'foo.md' },
        { ...file, id: 3, name: 'bar.md' },
        { ...file, id: 4, name: 'baz.md' },
      ],
      next: null,
    });
  });

  const { screen } = await renderWithRouter(Library);

  await screen.getByRole('button', { name: 'foo.md' }).click();
  await screen.getByRole('button', { name: 'Zoom in' }).click();

  const diagram = screen.getByRole('group', { name: 'Diagram' }).element();

  if (diagram instanceof HTMLElement) {
    diagram.focus();
  }

  await userEvent.keyboard('{ArrowRight}{Alt>}{ArrowRight}{/Alt}');
  await screen.getByRole('button', { name: 'Full screen' }).click();
  await userEvent.keyboard('{ArrowRight}{Escape}');
  await screen.getByRole('button', { name: 'Next' }).click();

  await expect
    .element(screen.getByRole('dialog', { name: 'bar.md' }))
    .toBeVisible();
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

test('swiping through pictures on a phone goes past a page of files', async () => {
  await page.viewport(390, 844);
  await emulateTouch();

  const item = {
    conversation: { id: 1, title: 'foo' },
    createdAt: new Date(0).toISOString(),
    size: 1,
    upload: null,
  };

  const pages = new Map([
    [
      null,
      {
        items: Array.from({ length: 60 }, (_, index) => ({
          ...item,
          id: index + 1,
          kind: 'image',
          name: `image ${index + 1}`,
        })),
        next: 'files',
      },
    ],
    [
      'files',
      { items: [{ ...item, id: 61, kind: 'file', name: 'bar' }], next: 'last' },
    ],
    [
      'last',
      { items: [{ ...item, id: 62, kind: 'image', name: 'baz' }], next: null },
    ],
  ]);

  stubFetch(({ pathname, searchParams }) =>
    Response.json(
      pathname === '/api/library'
        ? pages.get(searchParams.get('cursor'))
        : { apps: [] }
    )
  );

  const { screen } = await renderWithRouter(Library);

  await screen.getByRole('button', { name: 'image 1', exact: true }).click();

  const slides = screen.getByRole('dialog').getByRole('listitem');

  await expect.element(slides).toHaveLength(60);

  slides.last().element().scrollIntoView({ behavior: 'instant' });

  await expect.element(slides).toHaveLength(61);
});
