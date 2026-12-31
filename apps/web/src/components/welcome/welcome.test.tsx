import { Toaster } from '@/components/ui/sonner';
import { renderWithRouter, stubFetch } from '@/test/helpers';
import { defaultPreferences } from '@lab/protocol/preferences';
import { expect, test } from 'vitest';

import { Welcome } from './welcome';

test('the first step says who invited you and shows an example of each thing', async () => {
  stubFetch(({ pathname }) =>
    Response.json(
      pathname === '/api/profile/inviter'
        ? { inviter: { image: null, name: 'Foo Bar' } }
        : { preferences: defaultPreferences }
    )
  );

  const { screen } = await renderWithRouter(() => <Welcome />, {
    path: '/welcome',
  });

  await expect.element(screen.getByText('Foo invited you')).toBeVisible();

  await screen.getByRole('button', { name: /^Make an app/ }).click();

  await expect
    .element(screen.getByText('Make a chore chart we can all tick off.'))
    .toBeVisible();
});

test('the second step opens on its title and says why a sign-in failed', async () => {
  stubFetch(() =>
    Response.json({
      connectors: [],
      inviter: null,
      preferences: defaultPreferences,
      services: [],
    })
  );

  const { router, screen } = await renderWithRouter(
    () => (
      <>
        <Welcome />
        <Toaster />
      </>
    ),
    { path: '/welcome?step=connect&error=expired' }
  );

  await expect
    .element(screen.getByRole('heading', { name: 'Connect what you use' }))
    .toHaveFocus();

  await expect
    .element(
      screen.getByText(
        'Couldn’t sign in to the connector because the sign-in expired. Try again.'
      )
    )
    .toBeVisible();

  expect(router.history.location.href).toBe('/welcome?step=connect');
});
