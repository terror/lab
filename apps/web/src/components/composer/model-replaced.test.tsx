import { composer } from '@/test/composer';
import { renderWithQuery, stubFetch } from '@/test/helpers';
import { expect, test } from 'vitest';

import { catalog } from '../../../.storybook/fixtures';

async function check(provider: string, expected: string) {
  const { screen } = await renderWithQuery(
    composer({ model: { id: 'foo', provider } })
  );

  await expect.element(screen.getByText(expected)).toBeVisible();
}

test('a chat on a model that is gone says what happens next', async () => {
  stubFetch(() => Response.json(catalog));

  await check(
    'bar',
    'This chat’s model is no longer available. Claude Sonnet 5.5 will answer.'
  );

  await check(
    'local',
    'This chat’s local model is no longer available. Choose another model to continue.'
  );
});
