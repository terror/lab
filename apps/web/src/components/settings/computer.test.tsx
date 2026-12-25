import { renderWithRouter, stubFetch } from '@/test/helpers';
import { expect, test } from 'vitest';

import { Computer } from './computer';

test('without a computer the admin is sent to Providers', async () => {
  stubFetch(({ pathname }) =>
    Response.json(
      pathname === '/api/profile'
        ? { admin: true }
        : { computer: null, network: 'full', provider: null }
    )
  );

  const { screen } = await renderWithRouter(Computer);

  await expect
    .element(screen.getByRole('link', { name: 'Open Providers' }))
    .toHaveAttribute('href', '/settings?section=providers');
});
