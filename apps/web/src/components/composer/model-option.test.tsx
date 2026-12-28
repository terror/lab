import { ProviderLogo } from '@/components/shared/provider-logo';
import { renderWithQuery, stubFetch } from '@/test/helpers';
import { expect, test } from 'vitest';
import { render } from 'vitest-browser-react';

import { catalog, longCatalog } from '../../../.storybook/fixtures';
import { ModelPicker } from './model-picker';

function mask(element: Element | null) {
  return element?.querySelector<HTMLElement>('[style*="mask-image"]')?.style
    .maskImage;
}

test('models show the logo of who made them', async () => {
  const [model] = catalog.models;

  stubFetch(() =>
    Response.json({
      ...catalog,
      models: [
        {
          ...model,
          id: 'anthropic/claude-sonnet-5.5',
          maker: 'anthropic',
          provider: 'vercel-ai-gateway',
          providerName: 'Vercel AI Gateway',
        },
      ],
    })
  );

  const { screen } = await renderWithQuery(
    <ModelPicker
      onChange={() => undefined}
      value={{
        id: 'anthropic/claude-sonnet-5.5',
        provider: 'vercel-ai-gateway',
        thinkingLevel: 'off',
      }}
    />
  );

  await screen.getByRole('button', { name: /^Model: / }).click();

  const option = screen.getByRole('menuitemradio', { name: /^Claude/ });

  await expect.element(option).toBeVisible();

  const anthropic = await render(<ProviderLogo id='anthropic' name='foo' />);

  expect(mask(option.element())).toBe(mask(anthropic.container));
});

test('a favorite model keeps the name of its button and shows as pressed', async () => {
  stubFetch(() => Response.json(longCatalog));

  const { screen } = await renderWithQuery(
    <ModelPicker
      onChange={() => undefined}
      value={{ id: 'gpt-5.5', provider: 'openai', thinkingLevel: 'off' }}
    />
  );

  await screen.getByRole('button', { name: 'Model: GPT-5.5' }).click();
  await screen.getByLabelText('Search models').fill('haiku');

  const favorite = screen.getByRole('button', {
    name: 'Favorite Claude Haiku 5.5',
  });

  await favorite.click();

  await expect.element(favorite).toHaveAttribute('aria-pressed', 'true');
});
