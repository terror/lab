import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-react';

import { SignInPage } from './sign-in-page';

const loading = vi.hoisted(() => Promise.withResolvers<void>());

vi.mock('@/components/landing/landing', async () => {
  await loading.promise;

  throw new Error('foo');
});

test('the plain way in shows only once the landing page can’t load', async () => {
  const onSignIn = vi.fn();

  const screen = await render(
    <SignInPage busy={false} onSignIn={onSignIn}>
      {null}
    </SignInPage>
  );

  expect(screen.container.textContent).toBe('');

  loading.resolve();

  await screen.getByRole('button', { name: 'Continue with Google' }).click();

  expect(onSignIn).toHaveBeenCalledOnce();
});
