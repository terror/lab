import { authClient } from '@/lib/data/auth';
import { renderWithQuery, stubFetch } from '@/test/helpers';
import { afterEach, expect, test, vi } from 'vitest';

import { SignIn } from './sign-in';

afterEach(() => {
  delete window.labDesktop;
});

function App() {
  const session = authClient.useSession();

  return session.data ? <p>{session.data.user.name}</p> : <SignIn />;
}

test('the desktop app signs in with what the browser hands back', async () => {
  window.labDesktop = { invoke: vi.fn() };

  const open = vi.spyOn(window, 'open').mockReturnValue(null);

  const sent = new Array<unknown>();

  stubFetch(({ pathname }, init) => {
    if (
      pathname === '/api/auth/handoff/accept' &&
      typeof init?.body === 'string'
    ) {
      sent.push(JSON.parse(init.body));
    }

    return Response.json(
      sent.length > 0 ? { session: { id: 'bar' }, user: { name: 'baz' } } : null
    );
  });

  const { screen } = await renderWithQuery(<App />);

  await screen.getByRole('button', { name: 'Continue with Google' }).click();

  await expect
    .element(screen.getByRole('status'))
    .toHaveTextContent('Finish signing in from your browser.');

  window.dispatchEvent(new CustomEvent('lab:signed-in', { detail: 'foo' }));

  await expect.element(screen.getByText('baz')).toBeVisible();

  const verifier = expect.stringMatching(/^[\w-]{43}$/);

  expect({ opened: open.mock.calls.map(([url]) => String(url)), sent }).toEqual(
    {
      opened: [
        expect.stringMatching(/^http:\/\/[^/]+\/desktop\?challenge=[\w-]{43}$/),
      ],
      sent: [{ token: 'foo', verifier }],
    }
  );
});
