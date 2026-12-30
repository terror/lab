import '@/index.css';
import { Toaster } from '@/components/ui/sonner';
import { preferencesQueryOptions } from '@/lib/data/preferences';
import { queryClient } from '@/lib/data/query-client';
import {
  emulateTouch,
  renderWithRouter,
  requestUrl,
  sent,
  sentPaths,
  stubFetch,
  stubRequestId,
} from '@/test/helpers';
import { defaultPreferences } from '@lab/protocol/preferences';
import { QueryClient, onlineManager } from '@tanstack/react-query';
import { expect, onTestFinished, test } from 'vitest';
import { userEvent } from 'vitest/browser';

import { SearchProvider } from './search-provider';

const pinned = [6, 7, 8].map((id) => ({ id, projectId: null, title: 'foo' }));

const recent = Array.from({ length: 6 }, (_, index) => ({
  id: index + 1,
  projectId: null,
  title: 'bar',
}));

function stubWorkspace(
  tried?: Record<string, boolean>,
  apps: object[] = [],
  answers: Record<string, () => Promise<Response> | Response> = {}
) {
  return stubFetch(({ pathname, searchParams }, init) => {
    const answer = answers[searchParams.get('q') ?? ''];

    if (answer) {
      return answer();
    }

    if (pathname === '/api/capabilities' && tried) {
      return Response.json({ tried });
    }

    if (init?.method === 'POST') {
      return Response.json({ error: 'bar' }, { status: 400 });
    }

    if (pathname === '/api/projects') {
      return Response.json({
        projects: Array.from({ length: 6 }, (_, index) => ({
          chats: 0,
          id: index + 7,
          instructions: '',
          name: 'baz',
        })),
      });
    }

    if (pathname === '/api/conversations') {
      const lists: Record<string, typeof recent> = { all: recent, pinned };

      return Response.json({
        conversations: lists[searchParams.get('filter') ?? ''] ?? [],
        next: null,
      });
    }

    return Response.json({
      apps,
      chats: [],
      default: null,
      files: [],
      models: [],
      projects: [],
      schedules: [],
    });
  });
}

async function openSearch(client?: QueryClient) {
  const { router, screen } = await renderWithRouter(
    () => (
      <>
        <SearchProvider>{null}</SearchProvider>
        <Toaster />
      </>
    ),
    { client }
  );

  await userEvent.keyboard('{Meta>}k{/Meta}');

  return { router, screen };
}

function hints() {
  return document.querySelector('[cmdk-root] > :last-child')?.textContent;
}

function values() {
  return [...document.querySelectorAll('[cmdk-item]')].map((item) =>
    item.getAttribute('data-value')
  );
}

test('an empty query lists chats, places to go, and actions', async () => {
  stubWorkspace();

  await openSearch();

  await expect
    .poll(values)
    .toEqual([
      'recent-6',
      'recent-7',
      'recent-1',
      'recent-2',
      'recent-3',
      'go-library',
      'go-projects',
      'go-scheduled',
      'go-trash',
      'go-settings',
      'go-project-7',
      'go-project-8',
      'go-project-9',
      'go-project-10',
      'go-project-11',
      'new-chat',
      'new-project',
      'theme',
    ]);

  expect(hints()).toBe('↑↓navigate↵openescclose');
});

test('pressing enter before the latest chats arrive opens the latest one', async () => {
  const held = Promise.withResolvers<void>();

  const workspace = stubWorkspace().getMockImplementation();

  stubFetch(async (url, init) => {
    if (url.pathname === '/api/conversations') {
      await held.promise;
    }

    return workspace?.(url, init) ?? Response.error();
  });

  const { router } = await openSearch();

  await expect.poll(() => values()[0]).toBe('go-library');

  await userEvent.keyboard('{Enter}');

  const before = router.state.location.pathname;

  held.resolve();

  await expect.poll(() => router.state.location.pathname).toBe('/c/6');

  expect(before).toBe('/');
});

test('a query lists the places to go whose title matches it', async () => {
  stubWorkspace();

  const { router, screen } = await openSearch();

  await screen.getByRole('combobox', { name: 'Search Lab' }).fill('trash');

  await expect.poll(values).toEqual(['go-trash', 'ask']);

  expect(hints()).toBe('↑↓navigate↵open⇥scope⌘↵ask Labescclose');

  await userEvent.keyboard('{Enter}');

  await expect
    .poll(() => ({
      pathname: router.state.location.pathname,
      search: router.state.location.search,
    }))
    .toEqual({ pathname: '/settings', search: { section: 'trash' } });
});

async function finds(query: string) {
  stubWorkspace();

  const { screen } = await openSearch();

  await screen.getByRole('combobox', { name: 'Search Lab' }).fill(query);

  await expect
    .element(screen.getByText(`Ask Lab about “${query}”`))
    .toBeVisible();

  const listed = values();

  await screen.unmount();

  return listed;
}

test('a query finds actions, and settings by what they hold', async () => {
  expect([
    await finds('Dark'),
    await finds('new project'),
    await finds('mode'),
    await finds('restore'),
    await finds('scene'),
  ]).toEqual([
    ['theme', 'settings-appearance', 'ask'],
    ['new-project', 'ask'],
    ['theme', 'settings-profile', 'settings-appearance', 'ask'],
    ['go-trash', 'ask'],
    ['settings-appearance', 'ask'],
  ]);
});

test('a query without matches says so instead of showing scopes', async () => {
  stubWorkspace();

  const { screen } = await openSearch();

  await screen.getByRole('combobox', { name: 'Search Lab' }).fill('foo');

  await expect.element(screen.getByText('No matches for “foo”.')).toBeVisible();
  await expect
    .element(screen.getByRole('group', { name: 'Scope' }))
    .not.toBeInTheDocument();

  expect(values()).toEqual(['ask']);
  expect(hints()).toBe('↑↓navigate↵open⌘↵ask Labescclose');
});

test('a failed search says so instead of reporting no matches', async () => {
  stubFetch(() => new Response(null, { status: 500 }));

  const { screen } = await openSearch(
    new QueryClient({ defaultOptions: { queries: { retry: false } } })
  );

  await screen.getByRole('combobox', { name: 'Search Lab' }).fill('foo');

  await expect
    .element(screen.getByText('Couldn’t search for “foo”.'))
    .toBeVisible();

  expect(screen.getByText('No matches for “foo”.').query()).toBeNull();

  stubWorkspace();

  await userEvent.keyboard('{Tab}{Enter}');

  await expect.element(screen.getByText('No matches for “foo”.')).toBeVisible();
});

test('asking Lab right after typing asks about the whole query and keeps it if that fails', async () => {
  const fetch = stubWorkspace();

  const { screen } = await openSearch(queryClient);

  const requestId = stubRequestId();

  const input = screen
    .getByRole('combobox', { name: 'Search Lab' })
    .element() as HTMLInputElement;

  Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    'value'
  )?.set?.call(input, 'foo');
  input.dispatchEvent(new Event('input', { bubbles: true }));

  await Promise.resolve();

  input.dispatchEvent(
    new KeyboardEvent('keydown', { bubbles: true, key: 'Enter', metaKey: true })
  );

  await expect.element(screen.getByText('bar')).toBeVisible();

  expect(sent(fetch, 'POST')).toEqual([
    [
      'POST',
      '/api/conversations',
      JSON.stringify({ content: 'foo', attachments: [], requestId }),
    ],
  ]);

  await expect
    .poll(() => window.localStorage.getItem('lab:foo:draft:new'))
    .toBe('"foo"');
});

test('control and enter asks Lab instead of opening the selected result', async () => {
  const fetch = stubWorkspace();

  const { screen } = await openSearch();

  await screen.getByRole('combobox', { name: 'Search Lab' }).fill('trash');

  await expect.poll(values).toEqual(['go-trash', 'ask']);

  await userEvent.keyboard('{Control>}{Enter}{/Control}');

  await expect
    .poll(() => sentPaths(fetch, 'POST'))
    .toEqual(['/api/conversations']);
});

test('asking Lab while offline says it will be sent later', async () => {
  onTestFinished(() => onlineManager.setOnline(true));

  stubWorkspace();

  const { screen } = await openSearch();

  onlineManager.setOnline(false);

  await userEvent.keyboard('foo{Meta>}{Enter}{/Meta}');

  await expect
    .element(
      screen.getByText('You’re offline. Lab will send this when you’re back.')
    )
    .toBeVisible();
});

test('the search box points at the selected result', async () => {
  stubWorkspace();

  const { screen } = await openSearch();

  const input = screen.getByRole('combobox', { name: 'Search Lab' });

  await input.fill('trash');

  await expect.poll(values).toEqual(['go-trash', 'ask']);

  await userEvent.keyboard('{ArrowDown}');

  const selected = screen.getByRole('option', { selected: true });

  await expect.element(selected).toHaveAttribute('data-value', 'ask');
  await expect
    .element(input)
    .toHaveAttribute('aria-activedescendant', selected.element().id);
});

test('opening search counts the palette as tried', async () => {
  const fetch = stubWorkspace();

  const client = new QueryClient();

  client.setQueryData(preferencesQueryOptions.queryKey, defaultPreferences);

  await openSearch(client);

  await expect
    .poll(() =>
      fetch.mock.calls.flatMap(([input, init]) =>
        requestUrl(input).pathname === '/api/preferences/hints'
          ? [init?.body]
          : []
      )
    )
    .toEqual([JSON.stringify({ id: 'palette' })]);
});

test('an empty query offers two untried things, and trying one drafts a new chat', async () => {
  stubWorkspace({
    apps: true,
    branches: false,
    helpers: false,
    images: false,
    plan: false,
    schedules: false,
  });

  const client = new QueryClient();

  client.setQueryData(preferencesQueryOptions.queryKey, defaultPreferences);

  const { router } = await openSearch(client);

  await expect
    .poll(values)
    .toEqual([
      'recent-6',
      'recent-7',
      'recent-1',
      'recent-2',
      'recent-3',
      'try-schedules',
      'try-images',
      'go-library',
      'go-projects',
      'go-scheduled',
      'go-trash',
      'go-settings',
      'go-project-7',
      'go-project-8',
      'go-project-9',
      'go-project-10',
      'go-project-11',
      'new-chat',
      'new-project',
      'theme',
    ]);

  await userEvent.click(
    document.querySelector('[data-value=try-images]') ?? document.body
  );

  await expect
    .poll(() => ({
      draft: window.localStorage.getItem('lab:foo:draft:new'),
      pathname: router.state.location.pathname,
    }))
    .toEqual({ draft: '"Make an image of …"', pathname: '/' });
});

test('an app opens on its own page', async () => {
  stubWorkspace(undefined, [
    {
      artifactId: 'foo',
      conversationId: 7,
      title: 'Foo',
      updatedAt: new Date(0).toISOString(),
    },
  ]);

  const { router, screen } = await openSearch();

  await screen.getByRole('combobox', { name: 'Search Lab' }).fill('foo');

  await expect.poll(values).toEqual(['app-7-foo', 'ask']);

  await userEvent.keyboard('{Enter}');

  await expect.poll(() => router.state.location.pathname).toBe('/apps/7/foo');
});

function found(...ids: number[]) {
  return Response.json({
    apps: [],
    chats: ids.map((id) => ({
      entryId: 9,
      id,
      projectId: null,
      snippet: null,
      title: 'baz',
      updatedAt: new Date(0).toISOString(),
    })),
    files: [],
    projects: [],
    schedules: [],
  });
}

test('enter before a search answers opens what it finds', async () => {
  const bar = Promise.withResolvers<Response>();

  stubWorkspace(undefined, [], { bar: () => bar.promise });

  const { router, screen } = await openSearch();

  const input = screen.getByRole('combobox', { name: 'Search Lab' });

  await input.fill('foo');

  await expect.element(screen.getByText('No matches for “foo”.')).toBeVisible();

  await input.fill('bar');

  await userEvent.keyboard('{Enter}');

  await expect.element(screen.getByText('Ask Lab about “bar”')).toBeVisible();

  expect([
    screen.getByText('No matches for “bar”.').query(),
    router.state.location.pathname,
  ]).toEqual([null, '/']);

  bar.resolve(found(1));

  await expect.poll(() => router.state.location.href).toBe('/c/1?at=9&q=bar');
});

async function landing(change: string) {
  const bar = Promise.withResolvers<Response>();

  stubWorkspace(undefined, [], {
    bar: () => bar.promise,
    foo: () => found(2, 3),
  });

  const { router, screen } = await openSearch();

  const input = screen.getByRole('combobox', { name: 'Search Lab' });

  await input.fill('foo');

  await expect.poll(values).toEqual(['chat-2', 'chat-3', 'ask']);

  await input.fill('bar');

  await userEvent.keyboard(`{Enter}${change}`);

  bar.resolve(found(1));

  await new Promise((resolve) => setTimeout(resolve, 100));

  await screen.unmount();

  return router.state.location.pathname;
}

test('enter before a search answers is dropped once you do something else', async () => {
  expect([
    await landing(''),
    await landing('{ArrowDown}'),
    await landing('{Backspace}'),
    await landing('{Escape}'),
  ]).toEqual(['/c/1', '/', '/', '/']);
});

test('the enter that ends a composition does not open what a search finds', async () => {
  const bar = Promise.withResolvers<Response>();

  stubWorkspace(undefined, [], { bar: () => bar.promise });

  const { router, screen } = await openSearch();

  const input = screen.getByRole('combobox', { name: 'Search Lab' });

  await input.fill('bar');

  input.element().dispatchEvent(
    new KeyboardEvent('keydown', {
      bubbles: true,
      isComposing: true,
      key: 'Enter',
    })
  );

  bar.resolve(found(1));

  await expect.poll(values).toEqual(['chat-1', 'ask']);

  await new Promise((resolve) => setTimeout(resolve, 100));

  expect(router.state.location.pathname).toBe('/');
});

function shownKeys() {
  return [...document.querySelectorAll('[cmdk-item] kbd')].filter((key) =>
    key.checkVisibility()
  );
}

test('a touch screen shows no keys to press', async () => {
  await emulateTouch();

  stubWorkspace();

  const { screen } = await openSearch();

  await expect.element(screen.getByText('New chat')).toBeVisible();

  const idle = shownKeys();

  await screen.getByPlaceholder('Search Lab').fill('foo');

  await expect.element(screen.getByText('Ask Lab about “foo”')).toBeVisible();

  expect([idle, shownKeys()]).toEqual([[], []]);
});
