import { Toaster } from '@/components/ui/sonner';
import { queryClient } from '@/lib/data/query-client';
import { renderWithQuery, sent, stubFetch } from '@/test/helpers';
import { expect, test } from 'vitest';

import { SignIn } from './sign-in';

test('a wrong password is said in place, and a failure in a toast', async () => {
  queryClient.clear();

  const statuses = [401, 500];

  const fetch = stubFetch(({ pathname }) =>
    pathname === '/api/sign-in'
      ? Response.json({ passwords: true })
      : Response.json({}, { status: statuses.shift() })
  );

  const { screen } = await renderWithQuery(
    <>
      <SignIn />
      <Toaster />
    </>,
    queryClient
  );

  await screen.getByLabelText('Email').fill('foo@bar.com');
  await screen.getByLabelText('Password').fill('baz');
  await screen.getByRole('button', { name: 'Sign in' }).click();

  await expect
    .element(screen.getByRole('alert'))
    .toHaveTextContent('That email and password don’t match.');

  await screen.getByRole('button', { name: 'Sign in' }).click();

  await expect
    .element(screen.getByText('Couldn’t sign in. Try again.'))
    .toBeVisible();

  expect(sent(fetch, 'POST')[0]).toEqual([
    'POST',
    '/api/auth/sign-in/email',
    JSON.stringify({ email: 'foo@bar.com', password: 'baz' }),
  ]);
});
