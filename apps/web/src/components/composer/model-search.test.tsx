import { renderWithQuery, stubFetch } from '@/test/helpers';
import { expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';

import { longCatalog } from '../../../.storybook/fixtures';
import { ModelPicker } from './model-picker';

test('typing keeps going to the search when a model takes the focus', async () => {
  stubFetch(() => Response.json(longCatalog));

  const { screen } = await renderWithQuery(
    <ModelPicker
      onChange={() => undefined}
      value={{ id: 'gpt-5.5', provider: 'openai', thinkingLevel: 'off' }}
    />
  );

  await screen.getByRole('button', { name: 'Model: GPT-5.5' }).click();

  const search = screen.getByLabelText('Search models');

  await expect.element(search).toHaveFocus();

  await userEvent.keyboard('opus');

  screen
    .getByRole('menuitemradio', { name: /^Claude Opus/ })
    .element()
    .focus();

  await userEvent.keyboard(' 5.5');

  await expect.element(search).toHaveValue('opus 5.5');
});
