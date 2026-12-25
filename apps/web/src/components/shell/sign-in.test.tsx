import { Toaster } from '@/components/ui/sonner';
import { authClient } from '@/lib/data/auth';
import { queryClient } from '@/lib/data/query-client';
import { renderWithQuery, stubFetch } from '@/test/helpers';
import { afterEach, expect, test, vi } from 'vitest';

import { SignIn } from './sign-in';

afterEach(() => {
  delete window.labDesktop;
  delete window.ReactNativeWebView;
});

function App() {
  const session = authClient.useSession();

  return session.data ? <p>{session.data.user.name}</p> : <SignIn />;
}

test('a browser that can’t sign in says so', async () => {
  stubFetch(() => Response.json({}, { status: 500 }));

  const { screen } = await renderWithQuery(
    <>
      <SignIn />
      <Toaster />
    </>,
    queryClient
  );

  await screen.getByRole('button', { name: 'Continue with Google' }).click();

  await expect
    .element(screen.getByText('Couldn’t sign in. Try again.'))
    .toBeVisible();
});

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

test('a page in the phone app signs in with the phone’s own session', async () => {
  const sent = new Array<unknown>();

  window.ReactNativeWebView = {
    postMessage: (message) => {
      sent.push(JSON.parse(message));

      window.dispatchEvent(new CustomEvent('lab:signed-in', { detail: 'foo' }));
    },
  };

  stubFetch(({ pathname }, init) => {
    if (
      pathname === '/api/auth/handoff/accept' &&
      typeof init?.body === 'string'
    ) {
      sent.push(JSON.parse(init.body));
    }

    return Response.json(null);
  });

  await renderWithQuery(<SignIn />);

  const secret = expect.stringMatching(/^[\w-]{43}$/);

  await expect
    .poll(() => sent)
    .toEqual([
      { challenge: secret, type: 'sign-in' },
      { token: 'foo', verifier: secret },
    ]);
});

test('a page in the phone app that can’t sign in shows its error', async () => {
  const sent = new Array<unknown>();

  window.ReactNativeWebView = {
    postMessage: (message) => {
      sent.push(JSON.parse(message));

      window.dispatchEvent(new CustomEvent('lab:signed-in', { detail: 'foo' }));
    },
  };

  stubFetch(() => Response.json({}, { status: 500 }));

  await renderWithQuery(<SignIn />);

  await expect
    .poll(() => sent)
    .toEqual([
      { challenge: expect.any(String), type: 'sign-in' },
      { title: 'Lab', type: 'title' },
    ]);
});
