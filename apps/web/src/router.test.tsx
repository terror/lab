import { loadWords } from '@/components/markdown/load-words';
import { authClient } from '@/lib/data/auth';
import { keepFirstRequest } from '@/lib/data/first-request';
import { preferencesQueryOptions } from '@/lib/data/preferences';
import { queryClient } from '@/lib/data/query-client';
import {
  FakeEventSource,
  fetchedPaths,
  renderWithQuery,
  sent,
  stubFetch,
} from '@/test/helpers';
import { type Welcome, defaultPreferences } from '@lab/protocol/preferences';
import { RouterProvider } from '@tanstack/react-router';
import { afterEach, expect, test, vi } from 'vitest';
import { cleanup } from 'vitest-browser-react';
import { page } from 'vitest/browser';

import { router } from './router';

vi.mock('@/components/markdown/load-words', { spy: true });

afterEach(cleanup);

async function renderApp() {
  queryClient.clear();

  authClient.$store.notify('$sessionSignal');

  const { screen } = await renderWithQuery(
    <RouterProvider router={router} />,
    queryClient
  );

  return screen;
}

test('an unreachable server offers a retry instead of signing in again', async () => {
  const server = { down: true };

  stubFetch(({ pathname }) => {
    if (server.down) {
      return Response.json({ error: 'foo' }, { status: 502 });
    }

    return pathname === '/api/auth/get-session'
      ? Response.json(null)
      : new Response(null, { status: 401 });
  });

  const screen = await renderApp();

  await expect.element(screen.getByText('Couldn’t load Lab')).toBeVisible();

  server.down = false;

  await screen.getByRole('button', { name: 'Retry' }).click();

  await expect
    .element(
      screen.getByRole('button', { name: 'Continue with Google' }).first()
    )
    .toBeVisible();
});

test('coming back to the app while signing in keeps the sign-in going', async () => {
  vi.stubGlobal('labDesktop', { invoke: vi.fn() });

  vi.spyOn(window, 'open').mockReturnValue(null);

  const session = { checking: false };

  const never = new Promise<Response>(() => undefined);

  const fetch = stubFetch(({ pathname }) =>
    session.checking && pathname === '/api/auth/get-session'
      ? never
      : Response.json(null)
  );

  const screen = await renderApp();

  await screen
    .getByRole('button', { name: 'Continue with Google' })
    .first()
    .click();

  await expect
    .element(screen.getByText('Finish signing in from your browser.').first())
    .toBeVisible();

  session.checking = true;

  const checks = () =>
    fetchedPaths(fetch).filter((path) => path === '/api/auth/get-session')
      .length;

  const before = checks();

  document.dispatchEvent(new Event('visibilitychange'));

  await expect.poll(checks).toBe(before + 1);

  window.dispatchEvent(new CustomEvent('lab:signed-in', { detail: 'foo' }));

  await expect
    .poll(() => fetchedPaths(fetch))
    .toContain('/api/auth/handoff/accept');
});

async function renderSignedIn(
  welcome: Welcome = 'none',
  preferences: { missing: boolean; status?: number } = { missing: false },
  models?: Promise<Response>
) {
  vi.stubGlobal('EventSource', FakeEventSource);

  const fetch = stubFetch(({ pathname }, init) => {
    if (pathname === '/api/auth/get-session') {
      return Response.json({
        session: {},
        user: { email: 'foo', id: 'foo', name: 'foo' },
      });
    }

    if (pathname === '/api/preferences') {
      if (preferences.missing) {
        return Response.json(
          { error: 'foo' },
          { status: preferences.status ?? 404 }
        );
      }

      return init?.method === 'PATCH'
        ? Response.json({ error: 'foo' }, { status: 500 })
        : Response.json({ preferences: { ...defaultPreferences, welcome } });
    }

    if (models && pathname === '/api/models') {
      return models;
    }

    return pathname.endsWith('/matches')
      ? Response.json({ entries: [2], words: [] })
      : Response.json({
          chats: [],
          connectors: [],
          conversations: [],
          forks: [],
          id: 1,
          models: [],
          next: null,
          projects: [],
          providers: [],
          runs: [],
          waiting: [],
        });
  });

  queryClient.clear();
  router.history.replace('/');

  return { fetch, screen: await renderApp() };
}

test('a link to a found message opens the find bar', async () => {
  const { screen } = await renderSignedIn();

  void router.navigate({
    params: { id: 1 },
    search: { at: 2, q: '3' },
    to: '/c/$id',
  });

  await expect
    .element(screen.getByPlaceholder('Find in this chat…'))
    .toHaveValue('3');
});

test('a project address without a number goes home', async () => {
  await renderSignedIn();

  void router.navigate({ href: '/projects/foo', viewTransition: false });

  await expect.poll(() => router.state.location.pathname).toBe('/');
});

test('a welcome that arrives late doesn’t interrupt a new person’s message', async () => {
  const preferences = { missing: true };

  const { screen } = await renderSignedIn('waiting', preferences);

  await screen.getByLabelText('Message').fill('foo');

  preferences.missing = false;

  await queryClient.invalidateQueries({ queryKey: ['preferences'] });

  await screen.getByLabelText('Message').fill('bar');

  expect([
    queryClient.getQueryData(preferencesQueryOptions.queryKey)?.welcome,
    router.state.location.pathname,
  ]).toEqual(['waiting', '/']);
});

test('a request from before signing in waits for a new person’s welcome', async () => {
  const preferences = { missing: true };

  keepFirstRequest('foo');

  const { screen } = await renderSignedIn('waiting', preferences);

  await expect.element(screen.getByLabelText('Message')).toHaveValue('foo');

  preferences.missing = false;

  await queryClient.invalidateQueries({ queryKey: ['preferences'] });

  await screen.getByRole('button', { name: 'Skip' }).click();

  await expect.element(screen.getByLabelText('Message')).toHaveValue('foo');
});

test('a new person sees the welcome at home until they leave it', async () => {
  const { fetch, screen } = await renderSignedIn('waiting');

  await expect
    .element(screen.getByRole('heading', { name: 'Welcome to Lab' }))
    .toHaveFocus();

  await screen.getByRole('button', { name: 'Skip' }).click();

  await expect.element(screen.getByLabelText('Message')).toBeVisible();

  await queryClient.invalidateQueries({ queryKey: ['preferences'] });

  const saved = ['PATCH', '/api/preferences', '{"welcome":"seen"}'];

  await expect.poll(() => sent(fetch, 'PATCH')).toEqual([saved, saved]);

  expect(router.state.location.pathname).toBe('/');
});

test('a new admin sets up Lab before the welcome', async () => {
  const { screen } = await renderSignedIn('setup');

  await expect
    .element(screen.getByRole('heading', { name: 'Set up Lab' }))
    .toHaveFocus();

  await screen.getByRole('button', { name: 'Skip' }).click();

  await expect
    .element(screen.getByRole('heading', { name: 'Welcome to Lab' }))
    .toHaveFocus();

  await router.navigate({ to: '/', viewTransition: false });

  expect(router.state.location.pathname).toBe('/');
});

test('skipping the welcome opens Lab while models are still loading', async () => {
  const never = new Promise<Response>(() => undefined);

  const { screen } = await renderSignedIn('none', undefined, never);

  await router.navigate({ to: '/welcome', viewTransition: false });

  router.clearCache();

  await screen.getByRole('button', { name: 'Skip' }).click();

  await expect.element(screen.getByLabelText('Message')).toBeVisible();
});

test('a new chat doesn’t wait for preferences that keep failing', async () => {
  const { screen } = await renderSignedIn('none', {
    missing: true,
    status: 500,
  });

  await router.navigate({ to: '/scheduled', viewTransition: false });

  router.clearCache();

  void router.navigate({ to: '/', viewTransition: false });

  await expect
    .element(screen.getByLabelText('Message'), { timeout: 1500 })
    .toBeVisible();
});

test('a coding agent’s request reaches its page unchanged', async () => {
  const request = 'client_id=foo&exp=1&resource=http%3A%2F%2Fbar&sig=a%2Bb%3D';

  const { screen } = await renderSignedIn();

  void router.navigate({
    href: `/connect?${new URLSearchParams({ request }).toString()}`,
    viewTransition: false,
  });

  await expect
    .element(
      screen.getByRole('heading', { name: 'Connect a coding agent to Lab?' })
    )
    .toBeVisible();

  expect(router.state.location.search).toEqual({ request });

  await router.navigate({ to: '/', viewTransition: false });
});

async function openApp() {
  await page.viewport(1280, 800);

  FakeEventSource.current = undefined;

  vi.stubGlobal('EventSource', FakeEventSource);

  const chat = {
    activity: 'idle',
    forks: [],
    id: 1,
    owned: true,
    pinned: false,
    projectId: null,
    running: false,
    shared: null,
    title: 'foo',
  };

  const fetch = stubFetch(({ pathname }) => {
    if (pathname === '/api/auth/get-session') {
      return Response.json({
        session: { id: 'bar' },
        user: { email: 'bar', id: 'bar', name: 'bar' },
      });
    }

    if (pathname === '/api/conversations') {
      return Response.json({ conversations: [chat], next: null });
    }

    if (pathname === '/api/schedules') {
      return Response.json({ tasks: [] });
    }

    if (pathname === '/api/trash') {
      return Response.json({ items: [] });
    }

    if (pathname === '/api/conversations/1') {
      return Response.json(chat);
    }

    if (pathname === '/api/conversations/1/view') {
      return Response.json({
        view: {
          conversation: { id: 1 },
          docs: {},
          entries: [
            {
              conversationId: 1,
              data: { text: 'baz' },
              id: 1,
              kind: 'lab.message',
              model: [{ content: 'baz', role: 'user', timestamp: 0 }],
            },
          ],
        },
      });
    }

    return Response.json({}, { status: 500 });
  });

  const screen = await renderApp();

  return { fetch, screen };
}

test('a page appears in one transition with its list already loaded', async () => {
  const { screen } = await openApp();

  const transition = vi.spyOn(document, 'startViewTransition');

  const seen = new Set<boolean>();

  const observer = new MutationObserver(() => {
    if (document.querySelector('main h1')?.textContent === 'Scheduled') {
      seen.add(document.querySelector('main [aria-busy=true]') !== null);
    }
  });

  observer.observe(document.body, { childList: true, subtree: true });

  await screen.getByRole('link', { exact: true, name: 'Scheduled' }).click();

  await expect.element(screen.getByText('Nothing on the clock')).toBeVisible();

  observer.disconnect();

  expect([...seen]).toEqual([false]);
  expect(transition).toHaveBeenCalledOnce();
});

test('a chat loads once on hover and appears complete', async () => {
  const { fetch, screen } = await openApp();

  const link = screen.getByRole('link', { exact: true, name: 'foo' }).first();

  await link.hover();

  const views = () =>
    fetchedPaths(fetch).filter((path) => path === '/api/conversations/1/view');

  await expect.poll(views).toHaveLength(1);

  expect(FakeEventSource.current).toBeUndefined();

  const seen = new Set<string>();

  const observer = new MutationObserver(() => {
    const transcript = document.querySelector('[aria-label=Transcript]');

    if (transcript) {
      seen.add(
        `${document.querySelector('main h1')?.textContent}: ${transcript.textContent}`
      );
    }
  });

  observer.observe(document.body, { childList: true, subtree: true });

  await link.click();

  await expect.element(screen.getByText('baz')).toBeVisible();

  observer.disconnect();

  expect([...seen]).toEqual([expect.stringMatching(/^foo: baz/)]);
  expect(views()).toHaveLength(1);
});

test('a settings section appears in one transition with its list already loaded', async () => {
  const { screen } = await openApp();

  await router.navigate({ to: '/settings' });

  const transition = vi.spyOn(document, 'startViewTransition');

  const seen = new Set<boolean>();

  const observer = new MutationObserver(() => {
    if (document.querySelector('h1')?.textContent === 'Trash') {
      seen.add(document.querySelector('[aria-busy=true]') !== null);
    }
  });

  observer.observe(document.body, { childList: true, subtree: true });

  await screen
    .getByRole('link', { exact: true, name: 'Trash' })
    .first()
    .click();

  await expect
    .element(screen.getByRole('heading', { level: 1, name: 'Trash' }))
    .toBeVisible();

  observer.disconnect();

  expect([...seen]).toEqual([false]);
  expect(transition).toHaveBeenCalledOnce();
});

test('the chat lists load without waiting for models or projects', async () => {
  queryClient.clear();

  const never = new Promise<Response>(() => undefined);

  const fetch = stubFetch(({ pathname }) =>
    ['/api/models', '/api/projects'].includes(pathname)
      ? never
      : Response.json({})
  );

  void router.navigate({ to: '/' });

  await expect
    .poll(() =>
      fetchedPaths(fetch).filter((path) =>
        path.startsWith('/api/conversations?')
      )
    )
    .toHaveLength(2);
});

test('home loads what a chat needs before one is opened', async () => {
  vi.mocked(loadWords).mockClear();

  await renderSignedIn();

  await expect.poll(() => vi.mocked(loadWords)).toHaveBeenCalled();

  expect(router.state.location.pathname).toBe('/');
});

test('a page asks once for the list it opens with', async () => {
  const { fetch, screen } = await openApp();

  await screen.getByRole('link', { exact: true, name: 'Scheduled' }).click();

  await expect.element(screen.getByText('Nothing on the clock')).toBeVisible();

  expect(
    fetchedPaths(fetch).filter((path) => path === '/api/schedules')
  ).toHaveLength(1);
});

test('the changelog opens without signing in', async () => {
  stubFetch(() => Response.json(null));

  const screen = await renderApp();

  void router.navigate({ to: '/changelog' });

  await expect
    .element(screen.getByRole('heading', { level: 1 }))
    .toHaveTextContent('Changelog');

  expect(document.title).toBe('Changelog · Lab');

  router.history.push('/');
});

test('the documentation opens without signing in', async () => {
  stubFetch(() => Response.json(null));

  const screen = await renderApp();

  void router.navigate({ href: '/docs' });

  await screen
    .getByRole('main')
    .getByRole('link', { name: /^Updates and backups/ })
    .click();

  await expect
    .element(screen.getByRole('heading', { level: 1 }))
    .toHaveTextContent('Updates and backups');

  expect([document.title, window.location.pathname]).toEqual([
    'Updates and backups · Lab',
    '/docs/running/backups',
  ]);

  router.history.push('/');
});

test('opening the documentation while signed out never shows an error', async () => {
  stubFetch(() => Response.json(null));

  const screen = await renderApp();

  const seen = new Set<string | null>();

  const observer = new MutationObserver(() => {
    seen.add(document.querySelector('[role=alert] h1')?.textContent ?? null);
  });

  observer.observe(document.body, { childList: true, subtree: true });

  await screen.getByRole('link', { name: 'Documentation' }).first().click();

  await expect
    .element(screen.getByRole('heading', { level: 1 }))
    .toHaveTextContent('Documentation');

  observer.disconnect();

  expect([...seen]).toEqual([null]);

  router.history.push('/');
});

test('going back from the documentation returns to the page you came from', async () => {
  stubFetch(() => Response.json(null));

  const screen = await renderApp();
  const heading = screen.getByRole('heading', { level: 1 });

  void router.navigate({ to: '/changelog' });

  await expect.element(heading).toHaveTextContent('Changelog');

  void router.navigate({ href: '/docs' });

  await expect.element(heading).toHaveTextContent('Documentation');

  router.history.back();

  await expect.element(heading).toHaveTextContent('Changelog');

  expect(window.location.pathname).toBe('/changelog');

  router.history.push('/');
});
