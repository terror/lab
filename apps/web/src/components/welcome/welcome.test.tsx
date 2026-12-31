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

async function expectTitle(
  name: string,
  profile: object | undefined,
  welcome: string
) {
  stubFetch(({ pathname }) =>
    pathname === '/api/profile'
      ? Response.json(profile ?? {}, { status: profile ? 200 : 400 })
      : Response.json({
          inviter: null,
          preferences: { ...defaultPreferences, welcome },
          providers: [],
        })
  );

  const { screen } = await renderWithRouter(() => <Welcome />, {
    path: '/welcome?step=setup',
  });

  await expect.element(screen.getByRole('heading', { name })).toBeVisible();
  await screen.unmount();
}

test('only the admin gets the steps for setting up Lab', async () => {
  await expectTitle('Set up Lab', { admin: true }, 'seen');
  await expectTitle('Set up Lab', undefined, 'setup');
  await expectTitle('Welcome to Lab', { admin: false }, 'seen');
  await expectTitle('Welcome to Lab', undefined, 'none');
});

test('finishing on another device doesn’t close a provider being connected', async () => {
  const preferences = { ...defaultPreferences, welcome: 'setup' };

  stubFetch(() =>
    Response.json({
      admin: true,
      inviter: null,
      preferences,
      providers: [
        {
          configured: false,
          fields: [{ id: 'apiKey', label: 'API key', secret: true }],
          id: 'openai',
          kind: 'model',
          kindLabel: 'Models',
          name: 'OpenAI',
        },
      ],
    })
  );

  const { client, router, screen } = await renderWithRouter(() => <Welcome />, {
    path: '/welcome?step=setup',
  });

  await screen.getByRole('button', { name: 'Connect OpenAI' }).click();
  await screen.getByLabelText('API key').fill('foo');

  preferences.welcome = 'seen';

  await client.invalidateQueries();

  await expect.element(screen.getByLabelText('API key')).toHaveValue('foo');

  expect(router.state.location.href).toBe('/welcome?step=setup');
});
