import type { ModelChoice } from '@/lib/data/models';
import { renderWithQuery, stubFetch } from '@/test/helpers';
import { useState } from 'react';
import { expect, test, vi } from 'vitest';

import { catalog, longCatalog } from '../../../.storybook/fixtures';
import { ModelPicker } from './model-picker';

function Picker({
  initial,
  onChange,
}: {
  initial: ModelChoice;
  onChange: (model: ModelChoice) => void;
}) {
  const [value, setValue] = useState(initial);

  return (
    <ModelPicker
      onChange={(model) => {
        onChange(model);
        setValue(model);
      }}
      value={value}
    />
  );
}

async function open(initial: ModelChoice, models = catalog) {
  stubFetch(() => Response.json(models));

  const onChange = vi.fn();

  const { screen } = await renderWithQuery(
    <Picker initial={initial} onChange={onChange} />
  );

  return { onChange, screen };
}

const gpt = {
  id: 'gpt-5.5',
  provider: 'openai',
  thinkingLevel: 'max',
} as const;

const haiku = { id: 'claude-haiku-5.5', provider: 'anthropic' };

test('the button names a level only when it was changed', async () => {
  const { screen } = await open(gpt);

  const trigger = screen.getByRole('button', { name: /^Model: / });

  await expect.element(trigger).toHaveTextContent('Model: GPT-5.5Max');

  await trigger.click();
  await screen.getByRole('menuitem', { name: /^Thinking/ }).click();
  await screen.getByRole('menuitemradio', { name: 'Off' }).click();

  await expect.element(trigger).toHaveAccessibleName('Model: GPT-5.5');
});

test('a short list picks in one click and remembers how much each model thinks', async () => {
  const { onChange, screen } = await open(gpt);

  const pick = async (name: RegExp) => {
    await screen.getByRole('button', { name: /^Model: / }).click();
    await screen.getByRole('menuitemradio', { name }).click();
    await expect.element(screen.getByRole('menu')).not.toBeInTheDocument();
  };

  await screen.getByRole('button', { name: /^Model: / }).click();

  const models = screen.getByRole('menuitemradio');

  await expect.poll(() => models.elements().length).toBe(5);

  expect(
    models
      .elements()
      .map((model) => [model.textContent, model === document.activeElement])
  ).toEqual([
    ['Claude Opus 5.5', false],
    ['Claude Sonnet 5.5Default', false],
    ['Claude Haiku 5.5', false],
    ['GPT-5.5', true],
    ['GPT-5.5 Pro', false],
  ]);

  await screen.getByRole('menuitemradio', { name: /^Claude Haiku/ }).click();
  await expect.element(screen.getByRole('menu')).not.toBeInTheDocument();

  await pick(/^GPT-5.5 Pro/);
  await pick(/^Claude Opus/);
  await pick(/^GPT-5.5$/);

  expect(onChange.mock.calls.flat()).toEqual([
    { ...haiku, thinkingLevel: 'off' },
    { id: 'gpt-5.5-pro', provider: 'openai', thinkingLevel: 'off' },
    { id: 'claude-opus-5.5', provider: 'anthropic', thinkingLevel: 'off' },
    gpt,
  ]);
});

test('a long list shows the default and recent models until you search', async () => {
  const { screen } = await open(gpt, longCatalog);

  const trigger = screen.getByRole('button', { name: /^Model: / });

  const models = screen.getByRole('menuitemradio');

  const listed = () => models.elements().map(({ textContent }) => textContent);

  await trigger.click();
  await expect
    .poll(listed)
    .toEqual(['Claude Sonnet 5.5Default', 'GPT-5.5OpenAI']);

  await screen.getByLabelText('Search models').fill('bar1');
  await expect
    .poll(listed)
    .toEqual(['Bar 1OpenRouter', 'Bar 10OpenRouter', 'Bar 11OpenRouter']);

  await models.first().click();
  await trigger.click();
  await expect
    .poll(listed)
    .toEqual(['Claude Sonnet 5.5Default', 'Bar 1OpenRouter', 'GPT-5.5OpenAI']);
});

test('on a phone the picker is a sheet that keeps thinking on its own page', async () => {
  const matchMedia = window.matchMedia.bind(window);

  vi.spyOn(window, 'matchMedia').mockImplementation((query) =>
    matchMedia(
      query === '(pointer: coarse) and (max-width: 767px)' ? 'all' : query
    )
  );

  const { onChange, screen } = await open(gpt);

  const trigger = screen.getByRole('button', { name: /^Model: / });

  const sheet = screen.getByRole('dialog');

  await trigger.click();
  await sheet.getByRole('button', { name: 'Claude Haiku 5.5' }).click();
  await expect.element(sheet).not.toBeInTheDocument();

  await trigger.click();
  await sheet.getByRole('button', { name: /^Thinking/ }).click();
  await sheet.getByRole('button', { exact: true, name: 'High' }).click();
  await expect.element(sheet).not.toBeInTheDocument();

  expect(onChange.mock.calls.flat()).toEqual([
    { ...haiku, thinkingLevel: 'off' },
    { ...haiku, thinkingLevel: 'high' },
  ]);
});
