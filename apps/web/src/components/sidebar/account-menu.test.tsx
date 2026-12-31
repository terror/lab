import { renderWithRouter } from '@/test/helpers';
import { expect, test } from 'vitest';

import { AccountMenu } from './account-menu';

test('the account menu opens the changelog', async () => {
  const { router, screen } = await renderWithRouter(() => (
    <AccountMenu
      user={{
        createdAt: new Date(0),
        email: 'bar',
        emailVerified: true,
        id: 'baz',
        name: 'foo',
        updatedAt: new Date(0),
      }}
    />
  ));

  await screen.getByRole('button').click();
  await screen.getByRole('menuitem', { name: 'Changelog' }).click();

  await expect.poll(() => router.state.location.pathname).toBe('/changelog');
});
