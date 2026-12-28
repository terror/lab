import { Conversation } from '@/components/chat/conversation';
import { NewChat } from '@/components/home/new-chat';
import { SearchProvider } from '@/components/search/search-provider';
import { BudgetAlert } from '@/components/settings/budget';
import { loadMarkdown } from '@/components/shared/load-markdown';
import { ErrorPage } from '@/components/shell/error-page';
import { MacLink } from '@/components/shell/mac-link';
import { OpenDesktop } from '@/components/shell/open-desktop';
import { PageLoadError } from '@/components/shell/page-load-error';
import { SignIn } from '@/components/shell/sign-in';
import { Updates } from '@/components/shell/updates';
import { Workspace } from '@/components/shell/workspace';
import { enterAccount } from '@/lib/data/account';
import {
  artifactIdParam,
  artifactIds,
  pinsQueryOptions,
} from '@/lib/data/artifacts';
import { authClient, useUser } from '@/lib/data/auth';
import { openConversation } from '@/lib/data/conversation-stream';
import {
  conversationsQueryOptions,
  prefetchSidebar,
} from '@/lib/data/conversations';
import { librarySearchSchema, openLibrary } from '@/lib/data/library';
import { modelsQueryOptions } from '@/lib/data/models';
import {
  preferencesQueryOptions,
  useStoredPreferences,
} from '@/lib/data/preferences';
import { projectsQueryOptions } from '@/lib/data/projects';
import { queryClient } from '@/lib/data/query-client';
import { readySoon } from '@/lib/data/ready';
import { schedulesQueryOptions } from '@/lib/data/schedules';
import { openSettings, settingsSearchSchema } from '@/lib/data/settings';
import { Alerts } from '@/lib/feel/alerts';
import { useFonts } from '@/lib/feel/fonts';
import { pageTransition } from '@/lib/feel/page-transition';
import { useThemeClass } from '@/lib/feel/theme';
import { inDesktopApp, inPhoneApp, openPagesOnPhone } from '@/lib/native';
import { defaultPreferences } from '@lab/server/schemas';
import {
  Navigate,
  Outlet,
  createRootRoute,
  createRoute,
  lazyRouteComponent,
  createRouter,
  notFound,
  useLocation,
} from '@tanstack/react-router';
import { useMemo, useState } from 'react';
import { z } from 'zod';

function Root() {
  const session = authClient.useSession();
  const [checked, setChecked] = useState(false);

  if (!checked && !session.isPending && !session.error) {
    setChecked(true);
  }

  if (session.data) {
    const { id } = session.data.user;

    return <SignedIn key={id} userId={id} />;
  }

  if (checked) {
    return <SignIn />;
  }

  return session.error ? (
    <PageLoadError onRetry={() => session.refetch()} />
  ) : null;
}

function SignedIn({ userId }: { userId: string }) {
  enterAccount(userId, queryClient);

  useStoredPreferences();
  useThemeClass();
  useFonts();

  return (
    <SearchProvider>
      <Outlet />
      <Updates />
      <BudgetAlert />
      <Alerts />
      {inDesktopApp() && <MacLink />}
    </SearchProvider>
  );
}

function NewChatPage() {
  const { people } = newChatRoute.useSearch();

  return <NewChat key={people?.join()} people={people} user={useUser()} />;
}

function ConversationPage() {
  const { id } = conversationRoute.useParams();
  const { agent, app, at, q } = conversationRoute.useSearch();
  const navigate = conversationRoute.useNavigate();
  const visit = useLocation({ select: ({ state }) => state.visit });

  const arrival = useMemo(
    () => (at === undefined ? undefined : { at, q, visit }),
    [at, q, visit]
  );

  return (
    <Conversation
      key={id}
      agent={agent}
      app={app}
      arrival={arrival}
      id={id}
      onAgent={(next) => void navigate({ search: { agent: next, app } })}
      onApp={(next) => void navigate({ search: { app: next } })}
    />
  );
}

const conversationSearchSchema = z.object({
  agent: z.number().int().positive().optional().catch(undefined),
  app: z.string().regex(artifactIds).optional().catch(undefined),
  at: z.number().int().positive().optional().catch(undefined),
  q: z.coerce.string().optional().catch(undefined),
});

function positiveId(value: string) {
  const id = Number(value);

  if (!Number.isInteger(id) || id <= 0) {
    throw notFound();
  }

  return id;
}

const rootRoute = createRootRoute({
  component: Root,
  notFoundComponent: () => <Navigate replace to='/' />,
});

async function loadChatSort() {
  const { chatSort } = await queryClient
    .query({ ...preferencesQueryOptions, staleTime: 'static' })
    .catch(() => defaultPreferences);

  return chatSort;
}

async function loadSidebar() {
  await prefetchSidebar(queryClient, await loadChatSort());
}

async function loadProjectChats(id: number) {
  await queryClient.infiniteQuery({
    ...conversationsQueryOptions({ project: id }, await loadChatSort()),
    staleTime: 'static',
  });
}

const chatRoute = createRoute({
  component: Workspace,
  getParentRoute: () => rootRoute,
  id: 'chat',
  loader: async () => {
    await Promise.allSettled([
      queryClient.query({ ...modelsQueryOptions, staleTime: 'static' }),
      queryClient.query(projectsQueryOptions),
      ...(inPhoneApp() ? [] : [loadSidebar()]),
    ]);
  },
});

const newChatSearchSchema = z.object({
  people: z.array(z.string()).min(1).optional().catch(undefined),
});

const newChatRoute = createRoute({
  component: NewChatPage,
  getParentRoute: () => chatRoute,
  path: '/',
  validateSearch: (search) => newChatSearchSchema.parse(search),
});

const libraryRoute = createRoute({
  component: lazyRouteComponent(
    () => import('@/components/library/library'),
    'Library'
  ),
  getParentRoute: () => chatRoute,
  loader: () => openLibrary(queryClient),
  path: '/library',
  validateSearch: (search) => librarySearchSchema.parse(search),
});

const scheduledRoute = createRoute({
  component: lazyRouteComponent(
    () => import('@/components/scheduled/scheduled'),
    'Scheduled'
  ),
  getParentRoute: () => chatRoute,
  loader: () =>
    readySoon([
      queryClient.query({ ...schedulesQueryOptions, staleTime: 'static' }),
    ]),
  path: '/scheduled',
});

const projectsRoute = createRoute({
  component: lazyRouteComponent(
    () => import('@/components/projects/projects'),
    'Projects'
  ),
  getParentRoute: () => chatRoute,
  path: '/projects',
});

const projectRoute = createRoute({
  component: lazyRouteComponent(
    () => import('@/components/projects/project'),
    'Project'
  ),
  getParentRoute: () => chatRoute,
  params: {
    parse: ({ projectId }) => ({ projectId: positiveId(projectId) }),
    stringify: ({ projectId }) => ({ projectId: String(projectId) }),
  },
  loader: ({ params }) =>
    readySoon([
      loadProjectChats(params.projectId),
      queryClient.query({ ...pinsQueryOptions, staleTime: 'static' }),
    ]),
  path: '/projects/$projectId',
});

const conversationRoute = createRoute({
  component: ConversationPage,
  getParentRoute: () => chatRoute,
  gcTime: 0,
  params: {
    parse: ({ id }) => ({ id: positiveId(id) }),
    stringify: ({ id }) => ({ id: String(id) }),
  },
  loader: async ({ location, params }) => {
    const { at } = conversationSearchSchema.parse(location.search);

    await Promise.allSettled([
      openConversation(queryClient, params.id, at),
      loadMarkdown(),
    ]);
  },
  path: '/c/$id',
  preloadGcTime: 0,
  validateSearch: (search) => conversationSearchSchema.parse(search),
});

const appRoute = createRoute({
  component: lazyRouteComponent(
    () => import('@/components/artifacts/artifact-page'),
    'ArtifactPage'
  ),
  getParentRoute: () => chatRoute,
  params: {
    parse: ({ artifactId, conversationId }) => ({
      artifactId: artifactIdParam(artifactId),
      conversationId: positiveId(conversationId),
    }),
    stringify: ({ artifactId, conversationId }) => ({
      artifactId,
      conversationId: String(conversationId),
    }),
  },
  path: '/apps/$conversationId/$artifactId',
});

const settingsRoute = createRoute({
  component: lazyRouteComponent(
    () => import('@/components/settings/settings'),
    'Settings'
  ),
  getParentRoute: () => rootRoute,
  validateSearch: (search) => settingsSearchSchema.parse(search),
  loaderDeps: ({ search }) => ({ section: search.section }),
  loader: ({ deps }) => openSettings(queryClient, deps.section),
  path: '/settings',
});

const desktopSearchSchema = z.object({
  challenge: z.string().optional().catch(undefined),
});

function DesktopPage() {
  const { challenge } = desktopRoute.useSearch();

  return challenge ? (
    <OpenDesktop challenge={challenge} />
  ) : (
    <Navigate replace to='/' />
  );
}

const desktopRoute = createRoute({
  component: DesktopPage,
  getParentRoute: () => rootRoute,
  path: '/desktop',
  validateSearch: (search) => desktopSearchSchema.parse(search),
});

const routeTree = rootRoute.addChildren([
  chatRoute.addChildren([
    newChatRoute,
    libraryRoute,
    scheduledRoute,
    projectRoute,
    projectsRoute,
    conversationRoute,
    appRoute,
  ]),
  desktopRoute,
  settingsRoute,
]);

export const router = createRouter({
  defaultErrorComponent: ErrorPage,
  defaultPreload: inPhoneApp() ? false : 'intent',
  defaultPreloadDelay: 80,
  defaultViewTransition: pageTransition(),
  routeTree,
});

if (inPhoneApp()) {
  openPagesOnPhone(router);
}

declare module '@tanstack/react-router' {
  interface HistoryState {
    visit?: number;
    write?: number;
  }

  interface Register {
    router: typeof router;
  }
}
