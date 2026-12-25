import { Tile } from '@/components/library/library-tile';
import { renderWithQuery } from '@/test/helpers';
import axe from 'axe-core';
import { expect, test } from 'vitest';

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
