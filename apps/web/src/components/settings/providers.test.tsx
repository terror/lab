import { renderWithQuery, sentPaths, stubFetch } from '@/test/helpers';
import { expect, test } from 'vitest';

import { Providers } from './providers';

test('deleting a provider names what it stores and asks first', async () => {
  const fetch = stubFetch(({ pathname }) =>
    pathname === '/api/providers'
      ? Response.json({
          providers: [
            {
              configured: true,
              fields: [
                { id: 'apiKey', label: 'Access token', secret: true },
                { id: 'bob', label: 'Team ID', secret: false },
              ],
              id: 'foo',
              kind: 'model',
              kindLabel: 'bar',
              name: 'baz',
            },
          ],
        })
      : new Response(null, { status: 204 })
  );

  const { screen } = await renderWithQuery(<Providers />);

  await expect.element(screen.getByText('Access token, Team ID')).toBeVisible();

  await screen.getByRole('button', { name: 'Options for baz' }).click();
  await screen.getByRole('menuitem', { name: 'Delete' }).click();

  await expect
    .element(screen.getByRole('alertdialog'))
    .toHaveAccessibleDescription(
      'Lab will delete the saved access token and team ID for baz. This can’t be undone.'
    );

  await screen
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Delete' })
    .click();

  await expect
    .poll(() => sentPaths(fetch, 'DELETE'))
    .toEqual(['/api/providers/foo']);
});

test('a provider with nothing to fill in is added as it is', async () => {
  const fetch = stubFetch((_, init) =>
    init?.method === 'PUT'
      ? new Response(null, { status: 204 })
      : Response.json({
          providers: [
            {
              about: 'bob',
              configured: true,
              fields: [],
              id: 'foo',
              kind: 'search',
              kindLabel: 'bar',
              name: 'baz',
            },
          ],
        })
  );

  const { screen } = await renderWithQuery(<Providers />);

  await expect.element(screen.getByText('bar', { exact: true })).toBeVisible();

  await expect
    .element(screen.getByRole('button', { name: 'Edit baz' }))
    .not.toBeInTheDocument();

  await screen.getByRole('button', { name: 'Add provider' }).click();
  await screen.getByRole('option').click();

  await expect.element(screen.getByText('bob')).toBeVisible();

  await screen.getByRole('button', { name: 'Add', exact: true }).click();

  await expect
    .poll(() => sentPaths(fetch, 'PUT'))
    .toEqual(['/api/providers/foo']);
});
