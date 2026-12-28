import { renderWithQuery, renderWithRouter, stubFetch } from '@/test/helpers';
import { QueryClient } from '@tanstack/react-query';
import { expect, test } from 'vitest';

import { Composer } from './composer';

const composer = (
  <Composer
    attachments={[]}
    draft=''
    model={undefined}
    onAttachmentsChange={() => undefined}
    onDraftChange={() => undefined}
    onModelChange={() => undefined}
    onSubmit={() => undefined}
  />
);

async function hint(admin: boolean) {
  stubFetch(({ pathname }) =>
    Response.json(
      pathname === '/api/profile' ? { admin } : { default: null, models: [] }
    )
  );

  const { screen } = await renderWithRouter(() => composer);

  const text = admin
    ? 'Add a model provider in Settings → Providers to start chatting.'
    : 'Lab doesn’t have any models yet. Ask the admin to add a provider.';

  await expect.element(screen.getByText(text)).toBeVisible();

  await screen.unmount();
}

test('without any models the composer says how to get some', async () => {
  await hint(false);
  await hint(true);
});

test('models that fail to load say so', async () => {
  stubFetch(({ pathname }) =>
    pathname === '/api/models'
      ? new Response(null, { status: 500 })
      : Response.json({ default: null, models: [] })
  );

  const { screen } = await renderWithQuery(
    composer,
    new QueryClient({ defaultOptions: { queries: { retry: false } } })
  );

  await expect.element(screen.getByText('Couldn’t load models.')).toBeVisible();
});
