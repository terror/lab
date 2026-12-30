import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-react';

import { SignInPage } from './sign-in-page';

vi.mock('@/components/landing/landing', () => {
  throw new Error('foo');
});

test('a landing page that can’t load leaves a plain way in', async () => {
  const onSignIn = vi.fn();

  const screen = await render(
    <SignInPage busy={false} onSignIn={onSignIn}>
      {null}
    </SignInPage>
  );

  await screen.getByRole('button', { name: 'Continue with Google' }).click();

  expect(onSignIn).toHaveBeenCalledOnce();
});
