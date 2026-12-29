import { renderWithQuery } from '@/test/helpers';
import axe from 'axe-core';
import { expect, test } from 'vitest';
import { render } from 'vitest-browser-react';

import { Tile } from './library-tile';

test('pdfs with a thumbnail show their first page', async () => {
  const item = {
    conversation: { id: 1, title: 'foo' },
    createdAt: '2026-01-01T00:00:00.000Z',
    id: 7,
    kind: 'file' as const,
    mimeType: 'text/plain',
    name: 'foo.pdf',
    preview: 'bar',
    size: 3,
  };

  const tile = async (upload: { id: string; thumbnail: boolean } | null) => {
    const screen = await render(
      <Tile
        item={{
          ...item,
          upload: upload && { ...upload, mimeType: 'application/pdf' },
        }}
        onOpen={() => undefined}
      />
    );

    const image = screen.container.querySelector('img')?.getAttribute('src');

    await screen.unmount();

    return image && new URL(image).pathname;
  };

  expect([
    await tile({ id: 'baz', thumbnail: true }),
    await tile({ id: 'baz', thumbnail: false }),
    await tile(null),
  ]).toEqual(['/api/library/7/thumbnail', undefined, undefined]);
});

test('images show their small preview', async () => {
  const screen = await render(
    <Tile
      item={{
        conversation: { id: 1, title: 'foo' },
        createdAt: '2026-01-01T00:00:00.000Z',
        id: 7,
        kind: 'image',
        mimeType: 'image/png',
        name: 'foo.png',
        preview: null,
        size: 3,
        upload: null,
      }}
      onOpen={() => undefined}
    />
  );

  expect(screen.container.querySelector('img')?.src).toBe(
    `${window.location.origin}/api/library/7/thumbnail`
  );
});

test('buttons name themselves with the text they show', async () => {
  const { screen } = await renderWithQuery(
    <Tile
      item={{
        conversation: { id: 1, title: 'foo' },
        createdAt: '2026-01-01T00:00:00.000Z',
        id: 7,
        kind: 'file',
        mimeType: 'text/plain',
        name: 'foo.md',
        preview: 'bar',
        size: 3,
        upload: null,
      }}
      onOpen={() => undefined}
    />
  );

  const { violations } = await axe.run(screen.container, {
    runOnly: ['label-content-name-mismatch'],
  });

  expect(violations).toEqual([]);
});
