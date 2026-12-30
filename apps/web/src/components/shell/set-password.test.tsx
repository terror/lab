import { renderWithQuery, sent, stubFetch } from '@/test/helpers';
import { expect, test, vi } from 'vitest';

import { SetPassword } from './set-password';

test('someone new gives their name and chooses a password', async () => {
  const onDone = vi.fn();

  const fetch = stubFetch(({ pathname }) =>
    Response.json(
      pathname === '/api/auth/password/link'
        ? { email: 'foo@bar.com', name: null }
        : { success: true }
    )
  );

  const { screen } = await renderWithQuery(
    <SetPassword onDone={onDone} token='foo' />
  );

  await expect
    .element(screen.getByRole('heading', { name: 'Welcome to Lab' }))
    .toBeVisible();

  await screen.getByLabelText('Name').fill('bar');
  await screen.getByLabelText('Password').fill('too short');

  const button = screen.getByRole('button', { name: 'Continue' });

  await expect.element(button).toBeDisabled();

  await screen.getByLabelText('Password').fill('long enough');
  await button.click();

  await expect.poll(() => onDone.mock.calls.length).toBe(1);

  expect(sent(fetch, 'POST').at(-1)).toEqual([
    'POST',
    '/api/auth/password/set',
    JSON.stringify({ name: 'bar', password: 'long enough', token: 'foo' }),
  ]);
});

test('someone known only chooses a new password', async () => {
  stubFetch(() => Response.json({ email: 'foo@bar.com', name: 'baz' }));

  const { screen } = await renderWithQuery(
    <SetPassword onDone={vi.fn()} token='foo' />
  );

  await expect
    .element(screen.getByRole('heading', { name: 'Choose a new password' }))
    .toBeVisible();

  await expect.element(screen.getByLabelText('Name')).not.toBeInTheDocument();
});

test('a link that no longer works says so', async () => {
  stubFetch(() => Response.json({ message: 'foo' }, { status: 400 }));

  const { screen } = await renderWithQuery(
    <SetPassword onDone={vi.fn()} token='foo' />
  );

  await expect.element(screen.getByRole('alert')).toHaveTextContent('foo');
});
