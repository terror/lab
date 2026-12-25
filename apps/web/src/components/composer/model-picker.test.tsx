import { ProviderLogo } from '@/components/shared/provider-logo';
import { renderWithQuery, stubFetch } from '@/test/helpers';
import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { userEvent } from 'vitest/browser';

import { catalog } from '../../../.storybook/fixtures';
import { ModelPicker } from './model-picker';

function mask(element: Element | null) {
  return element?.querySelector<HTMLElement>('[style*="mask-image"]')?.style
    .maskImage;
}

test('models show the logo of the provider they come through', async () => {
  const [model] = catalog.models;

  stubFetch(() =>
    Response.json({
      ...catalog,
      models: [
        {
          ...model,
          id: 'anthropic/claude-sonnet-5.5',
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

  const option = screen.getByRole('menuitem', { name: /^Claude/ });

  await expect.element(option).toBeVisible();

  const vercel = await render(<ProviderLogo id='vercel' name='foo' />);

  expect(mask(option.element())).toBe(mask(vercel.container));
});

test('a model without a chosen level shows the one it runs with', async () => {
  const [model] = catalog.models;

  stubFetch(() =>
    Response.json({
      ...catalog,
      models: [{ ...model, defaultLevel: 'high', id: 'foo', name: 'Foo' }],
    })
  );

  const { screen } = await renderWithQuery(
    <ModelPicker
      onChange={() => undefined}
      value={{ id: 'foo', provider: 'anthropic' }}
    />
  );

  await expect
    .element(screen.getByRole('button', { name: 'Model: Foo' }))
    .toHaveTextContent('Foo (High)');
});

test('typing keeps going to the search when a model takes the focus', async () => {
  stubFetch(() => Response.json(catalog));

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
    .getByRole('menuitem', { name: /^Claude Opus/ })
    .element()
    .focus();

  await userEvent.keyboard(' 5.5');

  await expect.element(search).toHaveValue('opus 5.5');
});

test('a favorite model keeps the name of its button and shows as pressed', async () => {
  stubFetch(() => Response.json(catalog));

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

test('on a phone the picker opens as a sheet that asks how much a model thinks', async () => {
  stubFetch(() => Response.json(catalog));

  const matchMedia = window.matchMedia.bind(window);

  vi.spyOn(window, 'matchMedia').mockImplementation((query) =>
    matchMedia(
      query === '(pointer: coarse) and (max-width: 767px)' ? 'all' : query
    )
  );

  const onChange = vi.fn();

  const { screen } = await renderWithQuery(
    <ModelPicker
      onChange={onChange}
      value={{ id: 'gpt-5.5', provider: 'openai', thinkingLevel: 'off' }}
    />
  );

  await screen.getByRole('button', { name: 'Model: GPT-5.5' }).click();

  const sheet = screen.getByRole('dialog', { name: 'Model' });

  await sheet.getByLabelText('Search models').fill('haiku');
  await sheet.getByRole('button', { name: 'Claude Haiku 5.5' }).click();
  await screen
    .getByRole('dialog', { name: 'Claude Haiku 5.5' })
    .getByRole('button', { name: 'High' })
    .click();

  await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument();

  expect(onChange.mock.calls).toEqual([
    [{ id: 'claude-haiku-5.5', provider: 'anthropic', thinkingLevel: 'high' }],
  ]);
});
