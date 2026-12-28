import { renderWithQuery, stubFetch } from '@/test/helpers';
import { expect, test, vi } from 'vitest';

import { catalog } from '../../../.storybook/fixtures';
import { ModelPicker } from './model-picker';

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
