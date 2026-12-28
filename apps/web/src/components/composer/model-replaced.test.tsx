import { composer } from '@/test/composer';
import { renderWithQuery, stubFetch } from '@/test/helpers';
import { expect, test } from 'vitest';

import { catalog } from '../../../.storybook/fixtures';

test('a chat on a model that is gone says which one will answer', async () => {
  stubFetch(() => Response.json(catalog));

  const { screen } = await renderWithQuery(
    composer({ model: { id: 'foo', provider: 'bar' } })
  );

  await expect
    .element(
      screen.getByText(
        'This chat’s model is no longer available. Claude Sonnet 5.5 will answer.'
      )
    )
    .toBeVisible();
});
