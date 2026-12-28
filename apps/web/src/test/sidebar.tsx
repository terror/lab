import { Sidebar } from '@/components/sidebar/sidebar';
import { usePathId } from '@/lib/location';
import {
  listedChat,
  renderWithQuery,
  renderWithRouter,
  stubFetch,
} from '@/test/helpers';
import { QueryClient } from '@tanstack/react-query';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { LazyMotion, domAnimation } from 'motion/react';
import type { ReactNode } from 'react';

export function renderSection(section: ReactNode) {
  return renderWithRouter(() => section, {
    client: new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  });
}

export async function renderSidebar({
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
