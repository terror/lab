import { composer } from '@/test/composer';
import { renderWithQuery, renderWithRouter, stubFetch } from '@/test/helpers';
import { QueryClient } from '@tanstack/react-query';
import { expect, test } from 'vitest';

async function hint(admin: boolean, limited: boolean, text: string) {
  stubFetch(({ pathname }) =>
    Response.json(
      pathname === '/api/profile'
        ? { admin }
        : { default: null, limited, models: [] }
    )
  );

  const { screen } = await renderWithRouter(() => composer());

  await expect.element(screen.getByText(text)).toBeVisible();

  await screen.unmount();
}

test('without any models the composer says how to get some', async () => {
  await hint(
    false,
    false,
    'Lab doesn’t have any models yet. Ask the admin to add a provider.'
  );
  await hint(
    true,
    false,
    'Add a model provider in Settings → Providers to start chatting.'
  );
  await hint(
    false,
    true,
    'None of the allowed models are connected. Ask the admin to choose one.'
  );
  await hint(
    true,
    true,
    'None of the allowed models are connected. Choose one in Settings → Workspace to start chatting.'
  );
});

test('models that fail to load say so', async () => {
  stubFetch(({ pathname }) =>
    pathname === '/api/models'
      ? new Response(null, { status: 500 })
      : Response.json({ default: null, models: [] })
  );

  const { screen } = await renderWithQuery(
    composer(),
    new QueryClient({ defaultOptions: { queries: { retry: false } } })
  );

  await expect.element(screen.getByText('Couldn’t load models.')).toBeVisible();
});
