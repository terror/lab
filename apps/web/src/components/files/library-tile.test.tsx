import { renderWithQuery } from '@/test/helpers';
import { libraryItem } from '@/test/library';
import axe from 'axe-core';
import { expect, test } from 'vitest';
import { render } from 'vitest-browser-react';

import { Tile } from './library-tile';

async function thumbnailOf(upload: { id: string; thumbnail: boolean } | null) {
  const screen = await render(
    <Tile
      item={libraryItem({
        name: 'foo.pdf',
        preview: 'bar',
        upload: upload && { ...upload, mimeType: 'application/pdf' },
      })}
      onOpen={() => undefined}
    />
  );

  const image = screen.container.querySelector('img')?.getAttribute('src');

  await screen.unmount();

  return image && new URL(image).pathname;
}

test('pdfs with a thumbnail show their first page', async () => {
  expect([
    await thumbnailOf({ id: 'baz', thumbnail: true }),
    await thumbnailOf({ id: 'baz', thumbnail: false }),
    await thumbnailOf(null),
  ]).toEqual(['/api/uploads/baz/thumbnail', undefined, undefined]);
});

test('images show their small preview', async () => {
  const screen = await render(
    <Tile
      item={libraryItem({ kind: 'image', mimeType: 'image/png' })}
      onOpen={() => undefined}
    />
  );

  expect(screen.container.querySelector('img')?.src).toBe(
    `${window.location.origin}/api/library/1/thumbnail`
  );
});

test('buttons name themselves with the text they show', async () => {
  const { screen } = await renderWithQuery(
    <Tile
      item={libraryItem({ name: 'foo.md', preview: 'bar' })}
      onOpen={() => undefined}
    />
  );

  const { violations } = await axe.run(screen.container, {
    runOnly: ['label-content-name-mismatch'],
  });

  expect(violations).toEqual([]);
});
