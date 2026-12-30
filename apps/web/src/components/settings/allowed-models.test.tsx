import { modelChoicesQueryOptions } from '@/lib/data/allowed-models';
import { renderWithQuery, sent, stubFetch } from '@/test/helpers';
import { expect, test } from 'vitest';

import { catalog } from '../../../.storybook/fixtures';
import { AllowedModels } from './allowed-models';

const models = catalog.models.map((model) => ({
  ...model,
  price: { input: 0.15, output: 3 },
}));

const key = (id: string) => {
  const model = models.find((option) => option.id === id);

  return { id, provider: model?.provider };
};

async function open(allowed: unknown, used: unknown[]) {
  const fetch = stubFetch(({ pathname }, init) => {
    if (init?.method === 'PUT') {
      return new Response(null, { status: 204 });
    }

    return Response.json(
      pathname === '/api/workspace/models' ? { allowed, models, used } : catalog
    );
  });

  const { screen } = await renderWithQuery(<AllowedModels />);

  await screen.getByRole('button', { name: /5$/ }).click();

  return { fetch, screen };
}

test('allowed models wait for the default model', async () => {
  stubFetch(({ pathname }) =>
    pathname === '/api/workspace/models'
      ? Response.json({ allowed: null, models, used: [] })
      : new Promise<Response>(() => undefined)
  );

  const { client, screen } = await renderWithQuery(<AllowedModels />);

  await expect
    .poll(() => client.getQueryData(modelChoicesQueryOptions.queryKey))
    .toEqual({ allowed: null, models, used: [] });

  expect(screen.container.innerHTML).toBe('');
});

test('choosing models starts from the ones in use', async () => {
  const { fetch, screen } = await open(null, [key('gpt-5.5')]);

  await screen.getByRole('button', { name: 'Only chosen' }).click();

  await expect
    .element(screen.getByRole('checkbox', { name: /^Claude Sonnet 5.5/ }))
    .toBeDisabled();

  await expect
    .element(screen.getByText('OpenAI, 1M context, $0.15 in, $3 out').first())
    .toBeVisible();

  await screen.getByLabelText('Search models').fill('opus');
  await screen.getByRole('checkbox', { name: /^Claude Opus 5.5/ }).click();
  await screen.getByRole('button', { name: 'Save' }).click();

  await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument();

  expect(sent(fetch, 'PUT')).toEqual([
    [
      'PUT',
      '/api/workspace/models',
      JSON.stringify({
        allowed: [
          key('claude-sonnet-5.5'),
          key('gpt-5.5'),
          key('claude-opus-5.5'),
        ],
      }),
    ],
  ]);
});

test('dropping a model in use says what its chats will switch to', async () => {
  const { fetch, screen } = await open(
    [key('claude-sonnet-5.5'), key('gpt-5.5')],
    [key('gpt-5.5')]
  );

  await screen.getByRole('checkbox', { name: 'GPT-5.5 from OpenAI' }).click();
  await screen.getByRole('button', { name: 'Save' }).click();

  const confirm = screen.getByRole('alertdialog', {
    name: 'Allow only 1 model?',
  });

  await expect
    .element(
      confirm.getByText(
        'Chats and scheduled tasks using GPT-5.5 will switch to Claude Sonnet 5.5.'
      )
    )
    .toBeVisible();

  const before = sent(fetch, 'PUT').length;

  await confirm.getByRole('button', { name: 'Save' }).click();

  await expect
    .poll(() => sent(fetch, 'PUT').map(([, , body]) => body))
    .toEqual([JSON.stringify({ allowed: [key('claude-sonnet-5.5')] })]);

  expect(before).toBe(0);
});
