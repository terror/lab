import { ProviderLogo } from '@/components/shared/provider-logo';
import type { ModelChoice } from '@/lib/data/models';
import { renderWithQuery, stubFetch } from '@/test/helpers';
import { useState } from 'react';
import { beforeEach, expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { userEvent } from 'vitest/browser';

import { catalog } from '../../../.storybook/fixtures';
import { ModelPicker } from './model-picker';

const [opus] = catalog.models;

const old = { ...opus, id: 'claude-opus-5', name: 'Claude Opus 5' };

beforeEach(() => localStorage.clear());

async function openPicker(
  initial: ModelChoice,
  {
    action,
    onChange,
  }: { action?: string; onChange: (model: ModelChoice) => void }
) {
  stubFetch(() =>
    Response.json({ ...catalog, models: [...catalog.models, old] })
  );

  function Picker() {
    const [value, setValue] = useState(initial);

    return (
      <ModelPicker
        action={action}
        onChange={(model) => {
          onChange(model);
          setValue(model);
        }}
        value={value}
      />
    );
  }

  const { screen } = await renderWithQuery(<Picker />);

  await screen.getByRole('button', { name: /^Model: / }).click();

  return screen;
}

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

  const option = screen.getByRole('option', { name: /^Claude/ });

  await expect.element(option).toBeVisible();

  const vercel = await render(<ProviderLogo id='vercel' name='foo' />);

  expect(mask(option.element())).toBe(mask(vercel.container));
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

test('a model and how much it thinks are picked side by side', async () => {
  const onChange = vi.fn();

  const screen = await openPicker(
    { id: 'claude-opus-5.5', provider: 'anthropic' },
    { onChange }
  );

  await expect
    .element(screen.getByRole('radio', { name: 'Default' }))
    .toBeChecked();

  await screen.getByRole('radio', { name: 'High' }).click();
  await screen.getByRole('button', { name: 'OpenAI' }).click();
  await screen.getByRole('option', { name: 'GPT-5.5 Pro' }).click();
  await screen.getByRole('radio', { name: 'Default' }).click();

  expect(onChange.mock.calls).toEqual([
    [{ id: 'claude-opus-5.5', provider: 'anthropic', thinkingLevel: 'high' }],
    [{ id: 'gpt-5.5-pro', provider: 'openai', thinkingLevel: 'high' }],
    [{ id: 'gpt-5.5-pro', provider: 'openai' }],
  ]);
});

test('older models wait behind Show more', async () => {
  const screen = await openPicker(
    { id: 'claude-opus-5.5', provider: 'anthropic' },
    { onChange: vi.fn() }
  );

  const older = screen.getByRole('option', {
    exact: true,
    name: 'Claude Opus 5',
  });

  await expect.element(older).not.toBeInTheDocument();
  await screen.getByRole('option', { name: 'Show more' }).click();
  await expect.element(older).toBeVisible();
});

test('starred models come first the next time the picker opens', async () => {
  const screen = await openPicker(
    { id: 'claude-opus-5.5', provider: 'anthropic' },
    { onChange: vi.fn() }
  );

  await screen
    .getByRole('button', { name: 'Favorite Claude Haiku 5.5' })
    .click();

  await userEvent.keyboard('{Escape}');
  await screen.getByRole('button', { name: /^Model: / }).click();

  await expect
    .element(screen.getByRole('button', { name: 'Favorites' }))
    .toHaveAttribute('aria-pressed', 'true');

  expect(
    screen
      .getByRole('option')
      .elements()
      .map((option) => option.textContent)
  ).toEqual(['Claude Haiku 5.5']);
});

test('the arrow keys move between providers, models and thinking', async () => {
  const onChange = vi.fn();

  const screen = await openPicker(
    { id: 'claude-opus-5.5', provider: 'anthropic', thinkingLevel: 'low' },
    { onChange }
  );

  const search = screen.getByLabelText('Search models');

  await expect.element(search).toHaveFocus();
  await userEvent.keyboard('{ArrowLeft}{ArrowDown}');
  await expect
    .element(screen.getByRole('button', { name: 'OpenAI' }))
    .toHaveFocus();
  await userEvent.keyboard('{Enter}{ArrowRight}');
  await expect.element(search).toHaveFocus();
  await userEvent.keyboard('{Enter}{ArrowRight}{ArrowDown>}');
  await expect
    .element(screen.getByRole('radio', { name: 'Medium' }))
    .toBeChecked();
  await userEvent.keyboard('{/ArrowDown}');

  expect(onChange.mock.calls).toEqual([
    [{ id: 'gpt-5.5', provider: 'openai', thinkingLevel: 'low' }],
    [{ id: 'gpt-5.5', provider: 'openai', thinkingLevel: 'medium' }],
  ]);
});

test('with an action nothing changes until it is pressed', async () => {
  const onChange = vi.fn();

  const screen = await openPicker(
    { id: 'claude-opus-5.5', provider: 'anthropic' },
    { action: 'foo', onChange }
  );

  await screen.getByRole('option', { name: /^Claude Haiku/ }).click();
  await screen.getByRole('radio', { name: 'Low' }).click();

  expect(onChange).not.toHaveBeenCalled();

  await screen.getByRole('button', { name: 'foo' }).click();

  expect(onChange.mock.calls).toEqual([
    [{ id: 'claude-haiku-5.5', provider: 'anthropic', thinkingLevel: 'low' }],
  ]);
});
