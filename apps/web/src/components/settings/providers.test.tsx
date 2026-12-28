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
