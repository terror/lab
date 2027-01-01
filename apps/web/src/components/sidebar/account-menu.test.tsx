import { renderWithRouter } from '@/test/helpers';
import { expect, test } from 'vitest';

import { AccountMenu } from './account-menu';

test.each([
  ['Changelog', '/changelog'],
  ['Documentation', '/docs'],
])('the account menu opens %s', async (name, path) => {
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
  await screen.getByRole('menuitem', { name }).click();

  await expect.poll(() => router.state.location.pathname).toBe(path);
});
