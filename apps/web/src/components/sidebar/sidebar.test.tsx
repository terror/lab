import { usePathId } from '@/lib/location';
import { listedChat, renderWithQuery, stubFetch } from '@/test/helpers';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { LazyMotion, domAnimation } from 'motion/react';
import { expect, test } from 'vitest';

import { Sidebar } from './sidebar';

async function renderSidebar({
  chats = [],
  collapsed = false,
  path = '/projects/7',
  pending,
  people = [],
  pinned = [],
  recents = [],
  shared = [],
  waiting = [{ id: 2, title: 'baz' }],
}: {
  chats?: unknown[];
  collapsed?: boolean;
  path?: string;
  pending?: 'chat' | 'sort' | 'summary';
  people?: unknown[];
  pinned?: unknown[][];
  recents?: unknown[];
  shared?: unknown[];
  waiting?: unknown[];
} = {}) {
  stubFetch(({ pathname, searchParams }) => {
    if (pathname === '/api/projects') {
      return Response.json({
        projects: [{ chats: 1, id: 7, instructions: '', name: 'foo' }],
      });
    }

    if (pathname === '/api/conversations/unread') {
      return Response.json({
        chats,
        runs: [{ id: 9, startedAt: null, step: null, title: null, tool: null }],
        waiting,
      });
    }

    if (pathname === '/api/conversations/people') {
      return Response.json({ people });
    }

    if (pathname === '/api/conversations/shared') {
      return Response.json({ chats: shared });
    }

    if (pathname === '/api/conversations/1') {
      return pending === 'summary'
        ? new Promise<Response>(() => undefined)
        : Response.json({ projectId: 7 });
    }

    if (pending === 'sort' && searchParams.get('sort') === 'title') {
      return new Promise<Response>(() => undefined);
    }

    if (searchParams.get('filter') === 'pinned') {
      const page = Number(searchParams.get('cursor') ?? 0);

      return Response.json({
        conversations: pinned[page] ?? [],
        next: page + 1 < pinned.length ? String(page + 1) : null,
      });
    }

    if (searchParams.get('filter') === 'recent') {
      return Response.json({ conversations: recents, next: null });
    }

    const conversations =
      searchParams.get('project') === '7'
        ? [{ ...listedChat(1, 'bar'), projectId: 7 }]
        : [];

    return Response.json({ conversations, next: null });
  });

  function Root() {
    return (
      <Sidebar
        collapsed={collapsed}
        onLeave={() => undefined}
        onNavigate={() => undefined}
        onProject={() => undefined}
        onSelect={() => undefined}
        onToggle={() => undefined}
        selected={usePathId('c')}
        user={{
          createdAt: new Date(0),
          email: 'foo@bar.com',
          emailVerified: true,
          id: 'foo',
          name: 'foo',
          updatedAt: new Date(0),
        }}
      />
    );
  }

  const root = createRootRoute({ component: Root });

  const chat = createRoute({
    getParentRoute: () => root,
    loader: () =>
      pending === 'chat' ? new Promise<void>(() => undefined) : undefined,
    params: { parse: ({ id }) => ({ id: Number(id) }) },
    path: '/c/$id',
  });

  const project = createRoute({
    getParentRoute: () => root,
    path: '/projects/$projectId',
  });

  const router = createRouter({
    history: createMemoryHistory({ initialEntries: [path] }),
    routeTree: root.addChildren([chat, project]),
  });

  return {
    router,
    ...(await renderWithQuery(
      <LazyMotion features={domAnimation}>
        <RouterProvider router={router} />
      </LazyMotion>
    )),
  };
}

test('clicking the open project collapses and expands its chats', async () => {
  const { screen } = await renderSidebar();

  const project = screen.getByRole('link', { name: 'foo', exact: true });

  await expect.element(screen.getByText('bar')).toBeVisible();

  await project.click();

  await expect.element(screen.getByText('bar')).not.toBeInTheDocument();
  await expect.element(project).toHaveAttribute('aria-expanded', 'false');

  await project.click();

  await expect.element(screen.getByText('bar')).toBeVisible();
});

test('opening the open project in a new tab keeps its chats shown', async () => {
  const { screen } = await renderSidebar();

  const project = screen.getByRole('link', { name: 'foo', exact: true });

  await expect.element(screen.getByText('bar')).toBeVisible();

  const prevented: boolean[] = [];

  window.addEventListener(
    'click',
    (event) => {
      prevented.push(event.defaultPrevented);
      event.preventDefault();
    },
    { once: true }
  );

  await project.click({ modifiers: ['Meta'] });

  await expect.element(project).toHaveAttribute('aria-expanded', 'true');

  expect(prevented).toEqual([false]);
});

test('a project says a chat in it needs you until its chats are shown', async () => {
  const { screen } = await renderSidebar({
    waiting: [{ id: 1, projectId: 7, title: 'bar' }],
  });

  await expect.element(screen.getByText('bar')).toBeVisible();

  const project = document.querySelector('[data-project-row]');

  const shown = project?.textContent;

  await screen.getByRole('link', { name: 'foo', exact: true }).click();

  await expect
    .element(screen.getByRole('link', { name: 'fooNeeds you' }))
    .toBeVisible();

  expect(shown).toBe('foo');
});

test('clicking a project from one of its chats opens the project', async () => {
  const { router, screen } = await renderSidebar({ path: '/c/1' });

  await expect.element(screen.getByText('bar')).toBeVisible();

  await screen.getByRole('link', { name: 'foo', exact: true }).click();

  await expect.poll(() => router.state.location.pathname).toBe('/projects/7');

  await expect.element(screen.getByText('bar')).toBeVisible();
});

test('a project keeps its chats open while one of them loads', async () => {
  const { screen } = await renderSidebar({ pending: 'chat' });

  const project = screen.getByRole('link', { name: 'foo', exact: true });

  await expect.element(screen.getByText('bar')).toBeVisible();

  screen
    .getByRole('link', { name: 'bar' })
    .element()
    .dispatchEvent(
      new MouseEvent('click', { bubbles: true, cancelable: true })
    );

  await expect.element(project).not.toHaveAttribute('aria-current');

  expect(screen.getByRole('link', { name: 'bar' }).query()).not.toBeNull();
});

test('a project keeps its chats open while the opened chat loads', async () => {
  const { screen } = await renderSidebar({ pending: 'summary' });

  await expect.element(screen.getByText('bar')).toBeVisible();

  screen
    .getByRole('link', { name: 'bar' })
    .element()
    .dispatchEvent(
      new MouseEvent('click', { bubbles: true, cancelable: true })
    );

  await expect
    .element(screen.getByRole('link', { name: 'bar' }))
    .toHaveAttribute('aria-current', 'page');
});

test('projects and recent chats scroll together', async () => {
  const { screen } = await renderSidebar();

  await expect.element(screen.getByText('bar')).toBeVisible();

  const scroller = (name: string) =>
    screen
      .getByRole('navigation', { name })
      .element()
      .closest('.overflow-y-auto');

  const [projects, chats] = ['Projects', 'Chats'].map(scroller);

  expect({ chats, projects: projects?.tagName }).toEqual({
    chats: projects,
    projects: 'DIV',
  });
});

test('hiding a section folds its list away', async () => {
  const { screen } = await renderSidebar();

  const projects = screen.getByRole('navigation', {
    includeHidden: true,
    name: 'Projects',
  });

  await screen.getByRole('button', { name: 'Hide projects' }).click();

  await expect.element(projects).not.toBeVisible();

  const show = screen.getByRole('button', { name: 'Show projects' });

  await expect.element(show).toHaveAttribute('aria-expanded', 'false');

  await show.click();

  await expect.element(projects).toBeVisible();
});

test('the recents header sorts chats from a menu', async () => {
  const { screen } = await renderSidebar({
    recents: [listedChat(4, 'quux')],
  });

  const sort = screen.getByRole('button', { name: 'Sort chats' });

  await sort.hover();

  await expect
    .element(screen.getByRole('tooltip', { name: 'Sort chats' }))
    .toBeInTheDocument();

  await sort.click();

  await expect.element(screen.getByRole('menu')).toBeVisible();

  expect(
    screen
      .getByRole('menuitemradio')
      .elements()
      .map((item) => [item.textContent, item.getAttribute('aria-checked')])
  ).toEqual([
    ['Recent activity', 'true'],
    ['Date created', 'false'],
    ['Title', 'false'],
  ]);
});

test('a new sort keeps the chats listed until they load in that order', async () => {
  const { screen } = await renderSidebar({
    pending: 'sort',
    recents: [listedChat(4, 'quux')],
  });

  const chat = screen.getByRole('link', { name: 'quux' });

  await expect.element(chat).toBeVisible();

  await screen.getByRole('button', { name: 'Sort chats' }).click();
  await screen.getByRole('menuitemradio', { name: 'Title' }).click();

  await expect.element(screen.getByRole('menu')).not.toBeInTheDocument();
  await expect.element(chat).toBeVisible();
});

function pin(id: number, title: string) {
  return { ...listedChat(id, title), pinned: true };
}

test('pinned chats keep loading past the first page', async () => {
  const { screen } = await renderSidebar({
    pinned: [[pin(5, 'corge')], [pin(6, 'grault')]],
  });

  await expect
    .element(screen.getByRole('link', { name: 'grault' }))
    .toBeVisible();

  expect(
    screen
      .getByRole('navigation', { name: 'Pinned chats' })
      .getByRole('link')
      .elements()
      .map((link) => link.textContent)
  ).toEqual(['corge', 'grault']);
});

test('the collapsed rail shows the mark at work and a dot when a chat needs you', async () => {
  const { screen } = await renderSidebar({ collapsed: true });

  const mark = screen.getByRole('button', { name: 'Expand sidebar' });

  await expect
    .poll(() =>
      [...mark.element().querySelectorAll<HTMLElement>('[data-slot]')].map(
        ({ dataset }) => [dataset.slot, dataset.state ?? dataset.tone]
      )
    )
    .toEqual([
      ['live-mark', 'thinking'],
      ['dot', 'attention'],
    ]);
});

test('the collapsed rail hops once when a chat finishes in the background', async () => {
  const chats: unknown[] = [];

  const { client, screen } = await renderSidebar({ chats, collapsed: true });

  const mark = screen.getByRole('button', { name: 'Expand sidebar' });

  const state = () =>
    mark
      .element()
      .querySelector('[data-slot=live-mark]')
      ?.getAttribute('data-state');

  await expect.poll(state).toBe('thinking');

  chats.push({
    finishedAt: '2026-01-01T00:00:00.000Z',
    id: 3,
    preview: 'foo',
    scheduled: false,
    title: 'bar',
  });

  await client.invalidateQueries();

  await expect.poll(state).toBe('done');
  await expect.poll(state, { timeout: 3_000 }).toBe('thinking');
});

test('shared chats are listed and a new one starts with the people chosen', async () => {
  const { router, screen } = await renderSidebar({
    people: [{ id: 'qux', image: null, name: 'qux' }],
    shared: [
      {
        id: 3,
        owned: false,
        running: false,
        title: 'corge',
        unread: false,
        waiting: false,
      },
    ],
  });

  await expect
    .element(screen.getByRole('link', { name: 'corge' }))
    .toBeVisible();

  await screen.getByRole('button', { name: 'New shared chat' }).click();

  const dialog = screen.getByRole('dialog').element();

  await expect
    .element(screen.getByRole('button', { name: 'Continue' }))
    .toBeDisabled();

  await screen.getByRole('checkbox', { name: 'qux' }).click();
  await screen.getByRole('button', { name: 'Continue' }).click();

  await expect
    .poll(() => router.state.location.href)
    .toBe('/?people=%5B%22qux%22%5D');
  await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument();

  expect(dialog.querySelector('h2')?.textContent).toBe('New shared chat');
});

async function middles(collapsed: boolean, names: string[]) {
  const { screen } = await renderSidebar({ collapsed });

  const found = names.map((name) => {
    const { height, top } = screen
      .getByRole('button', { exact: true, name })
      .or(screen.getByRole('link', { exact: true, name }))
      .last()
      .element()
      .getBoundingClientRect();

    return top + height / 2;
  });

  await screen.unmount();

  return found;
}

test('the top row lines up with the chat header, close to the rows below', async () => {
  await import('@/index.css');

  expect([
    await middles(false, ['Collapse sidebar', 'New chat']),
    await middles(true, ['Expand sidebar', 'Search', 'New chat']),
  ]).toEqual([
    [24, 74],
    [24, 68, 112],
  ]);
});

test('the collapsed rail says which page is open', async () => {
  const { screen } = await renderSidebar({ collapsed: true, path: '/' });

  await expect
    .element(screen.getByRole('link', { name: 'New chat' }))
    .toHaveAttribute('aria-current', 'page');
});

test('pages and projects in the sidebar are links', async () => {
  const { screen } = await renderSidebar();

  await expect
    .element(screen.getByRole('link', { name: 'Library' }))
    .toHaveAttribute('href', '/library');
  await expect
    .element(screen.getByRole('link', { name: 'foo', exact: true }))
    .toHaveAttribute('href', '/projects/7');
});
