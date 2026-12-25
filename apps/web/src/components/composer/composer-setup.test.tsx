import { renderWithRouter, stubFetch } from '@/test/helpers';
import { expect, test } from 'vitest';

import { Composer } from './composer';

async function hint(admin: boolean) {
  stubFetch(({ pathname }) =>
    Response.json(
      pathname === '/api/profile' ? { admin } : { default: null, models: [] }
    )
  );

  const { screen } = await renderWithRouter(() => (
    <Composer
      attachments={[]}
      draft=''
      model={undefined}
      onAttachmentsChange={() => undefined}
      onDraftChange={() => undefined}
      onModelChange={() => undefined}
      onSubmit={() => undefined}
    />
  ));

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
