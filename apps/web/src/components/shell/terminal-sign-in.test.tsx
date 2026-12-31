import { renderWithQuery, sent, stubFetch } from '@/test/helpers';
import { expect, test, vi } from 'vitest';

import { TerminalSignIn } from './terminal-sign-in';

vi.mock('@/lib/data/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/data/auth')>()),
  useUser: () => ({ email: 'foo@bar.com' }),
}));

test('the terminal gets a code to paste', async () => {
  const fetch = stubFetch(() => Response.json({ token: 'baz' }));

  const { screen } = await renderWithQuery(<TerminalSignIn challenge='foo' />);

  await screen.getByRole('button', { name: 'Show the code' }).click();

  await expect.element(screen.getByText('baz')).toBeVisible();

  expect(sent(fetch, 'POST')).toEqual([
    ['POST', '/api/auth/handoff/offer', JSON.stringify({ challenge: 'foo' })],
  ]);
});
