import { Toaster } from '@/components/ui/sonner';
import { authClient, refreshSession } from '@/lib/data/auth';
import { queryClient } from '@/lib/data/query-client';
import { inPanel } from '@/lib/extension/panel';
import { renderWithRouter, stubFetch } from '@/test/helpers';
import { expect, onTestFinished, test, vi } from 'vitest';

import { SignIn } from './sign-in';

vi.mock('@/lib/extension/panel', () => ({ inPanel: vi.fn(() => false) }));

function App() {
  const session = authClient.useSession();

  return session.data ? <p>{session.data.user.name}</p> : <SignIn />;
}

test('a refused account is told why where it signs in', async () => {
  onTestFinished(() => window.history.replaceState(null, '', '/'));

  stubFetch(() => Response.json({ passwords: false }));

  const cases = {
    foo: 'Couldn’t sign in. Try again.',
    not_allowed:
      'This account isn’t invited to Lab. Ask the admin for an invite.',
    removed:
      'You’re no longer part of Lab. Ask the admin if you want to come back.',
    suspended: 'Your access to Lab is suspended. Ask the admin to restore it.',
  };

  for (const [error, message] of Object.entries(cases)) {
    window.history.replaceState(null, '', `/?error=${error}`);

    const { screen } = await renderWithRouter(SignIn);

    await expect
      .element(
        screen.getByRole('heading', {
          name: 'Your household AI workspace',
        })
      )
      .toBeVisible();

    await expect.element(screen.getByRole('alert')).toHaveTextContent(message);

    await screen.unmount();
  }
});

test('a browser that can’t sign in says so', async () => {
  stubFetch(() => Response.json({}, { status: 500 }));

  const { screen } = await renderWithRouter(
    () => (
      <>
        <SignIn />
        <Toaster />
      </>
    ),
    { client: queryClient }
  );

  await screen
    .getByRole('button', { name: 'Continue with Google' })
    .first()
    .click();

  await expect
    .element(screen.getByText('Couldn’t sign in. Try again.'))
    .toBeVisible();
});

test('the desktop app signs in with what the browser hands back', async () => {
  vi.stubGlobal('labDesktop', { invoke: vi.fn() });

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

  const { screen } = await renderWithRouter(App);

  await screen
    .getByRole('button', { name: 'Continue with Google' })
    .first()
    .click();

  await expect
    .element(screen.getByRole('status').first())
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

test('the browser’s side panel signs in with a tab', async () => {
  vi.mocked(inPanel).mockReturnValue(true);

  const open = vi.spyOn(window, 'open').mockReturnValue(null);

  stubFetch(() =>
    Response.json(
      open.mock.calls.length > 0
        ? { session: { id: 'bar' }, user: { name: 'baz' } }
        : null
    )
  );

  refreshSession();

  const { screen } = await renderWithRouter(App);

  await screen.getByRole('button', { name: 'Continue in a new tab' }).click();

  await expect
    .element(screen.getByText('baz'), { timeout: 5000 })
    .toBeVisible();

  expect(open.mock.calls).toEqual([['/', '_blank']]);
});
