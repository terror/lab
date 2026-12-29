import { renderWithQuery, stubFetch } from '@/test/helpers';
import { expect, test } from 'vitest';

import { LibraryPicker } from './library-picker';

test('the library picker says when the library is empty', async () => {
  stubFetch(() => Response.json({ items: [], next: null }));

  const { screen } = await renderWithQuery(
    <LibraryPicker
      attached={new Set()}
      limit={1}
      onAdd={async () => undefined}
      onOpenChange={() => undefined}
      open
    />
  );

  await expect.element(screen.getByText('Empty shelves')).toBeVisible();
});
