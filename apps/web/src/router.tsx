import { ChangelogLoading } from '@/components/changelog/loading';
import { Conversation } from '@/components/chat/conversation';
import { DocsLoading } from '@/components/docs/loading';
import { Ask } from '@/components/home/ask';
import { NewChat } from '@/components/home/new-chat';
import { loadWords } from '@/components/markdown/load-words';
import { ConnectAgent } from '@/components/shell/connect-agent';
import { ErrorPage } from '@/components/shell/error-page';
import { OpenDesktop } from '@/components/shell/open-desktop';
import { Root } from '@/components/shell/root';
import { SetPassword } from '@/components/shell/set-password';
import { TerminalSignIn } from '@/components/shell/terminal-sign-in';
import { Workspace } from '@/components/shell/workspace';
import { pinsQueryOptions } from '@/lib/data/app-pins';
import { artifactIdParam, artifactIds } from '@/lib/data/artifact-ids';
import { useUser } from '@/lib/data/auth';
import { loadProjectChats, loadSidebar } from '@/lib/data/chat-lists';
import {
  connectorServicesQueryOptions,
  connectorsQueryOptions,
} from '@/lib/data/connectors';
import { openConversation } from '@/lib/data/conversation-stream';
import { dictationQueryOptions } from '@/lib/data/dictation';
import { useDraft } from '@/lib/data/drafts';
import { librarySearchSchema, openLibrary } from '@/lib/data/library';
import { modelsQueryOptions } from '@/lib/data/models';
import { preferencesQueryOptions } from '@/lib/data/preferences';
import { profileQueryOptions } from '@/lib/data/profile';
import { projectsQueryOptions } from '@/lib/data/projects';
import { queryClient } from '@/lib/data/query-client';
import { loadOnce, readySoon } from '@/lib/data/ready';
import { schedulesQueryOptions } from '@/lib/data/schedules';
import { openSettings, settingsSearchSchema } from '@/lib/data/settings';
import { startChatKey } from '@/lib/data/start-chat';
import {
  inviterQueryOptions,
  leaveWelcome,
  unseenWelcome,
  useWelcome,
  useWelcomeSaved,
  welcomeSearchSchema,
  welcomeStart,
} from '@/lib/data/welcome';
import { pageTransition } from '@/lib/feel/page-transition';
import { homeScreenHistory } from '@/lib/home-screen-history';
import { host } from '@/lib/host';
import { lazyPage } from '@/lib/lazy-page';
import { useIsMutating } from '@tanstack/react-query';
import {
  Navigate,
  createRootRoute,
  createRoute,
  createRouter,
  notFound,
  redirect,
  useLocation,
  useNavigate,
} from '@tanstack/react-router';
import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { z } from 'zod';

const PREFERENCES_WAIT_MS = 3000;

function WelcomeFirst({
  children,
  start,
}: {
  children: ReactNode;
  start: ReturnType<typeof welcomeStart> | undefined;
}) {
  const [draft] = useDraft('new');
  const [waiting] = useState(draft);
  const sending = useIsMutating({ mutationKey: startChatKey }) > 0;
  const [started, setStarted] = useState(false);

  if (!started && (sending || (draft && draft !== waiting))) {
    setStarted(true);
  }

  return start && !started ? (
    <Navigate replace search={start} to='/welcome' />
  ) : (
    children
  );
}

function NewChatPage() {
  const { people, temporary } = newChatRoute.useSearch();
  const user = useUser();
  const welcome = useWelcome();

  const waiting = welcome === 'setup' || welcome === 'waiting';

  const start =
    waiting && !people && !temporary
      ? welcomeStart(welcome === 'setup')
      : undefined;

  useWelcomeSaved();

  return (
    <WelcomeFirst start={start}>
      <NewChat
        key={people?.join() ?? String(temporary)}
        people={people}
        temporary={people ? undefined : temporary}
        user={user}
      />
    </WelcomeFirst>
  );
}

function AskPage() {
  return host.can('ask.close') ? <Ask /> : <Navigate replace to='/' />;
}

function LeaveWelcome() {
  const navigate = useNavigate();

  useEffect(() => {
    void leaveWelcome(queryClient);
    void navigate({ replace: true, to: '/' });
  }, [navigate]);

  return null;
}

function ConversationPage() {
  const { id } = conversationRoute.useParams();
  const { agent, app, at, q, side } = conversationRoute.useSearch();
  const navigate = conversationRoute.useNavigate();
  const visit = useLocation({ select: ({ state }) => state.visit });

  const arrival = useMemo(
    () => (at === undefined ? undefined : { at, q, visit }),
    [at, q, visit]
  );

  const onSide = useCallback(
    (next: number | undefined) => {
      if (next !== side || agent !== undefined) {
        void navigate({ search: { app, side: next } });
      }
    },
    [agent, app, navigate, side]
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
      onSide={onSide}
      side={side}
    />
  );
}

const conversationSearchSchema = z.object({
  agent: z.number().int().positive().optional().catch(undefined),
  app: z.string().regex(artifactIds).optional().catch(undefined),
  at: z.number().int().positive().optional().catch(undefined),
  q: z.coerce.string().optional().catch(undefined),
  side: z.number().int().positive().optional().catch(undefined),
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

const chatRoute = createRoute({
  component: Workspace,
  getParentRoute: () => rootRoute,
  id: 'chat',
  loader: async () => {
    await readySoon([
      loadOnce(queryClient, { ...dictationQueryOptions, retry: false }),
      loadOnce(queryClient, { ...modelsQueryOptions, retry: false }),
      queryClient.query({ ...projectsQueryOptions, retry: false }),
      loadSidebar(),
    ]);

    void loadWords().catch(() => undefined);
  },
});

const newChatSearchSchema = z.object({
  people: z.array(z.string()).min(1).optional().catch(undefined),
  temporary: z.literal(true).optional().catch(undefined),
});

const newChatRoute = createRoute({
  component: NewChatPage,
  getParentRoute: () => chatRoute,
  loader: async ({ location }) => {
    const { people, temporary } = newChatSearchSchema.parse(location.search);

    const { fetchFailureCount = 0 } =
      queryClient.getQueryState(preferencesQueryOptions.queryKey) ?? {};

    await readySoon(
      [loadOnce(queryClient, preferencesQueryOptions)],
      fetchFailureCount > 0 ? 0 : PREFERENCES_WAIT_MS
    );

    const welcome =
      people || temporary ? undefined : unseenWelcome(queryClient);

    if (welcome) {
      throw redirect({
        replace: true,
        search: welcomeStart(welcome === 'setup'),
        to: '/welcome',
      });
    }
  },
  path: '/',
  validateSearch: (search) => newChatSearchSchema.parse(search),
});

const askRoute = createRoute({
  component: AskPage,
  getParentRoute: () => rootRoute,
  loader: () =>
    readySoon([
      loadOnce(queryClient, { ...dictationQueryOptions, retry: false }),
      loadOnce(queryClient, { ...modelsQueryOptions, retry: false }),
    ]),
  path: '/ask',
});

const libraryRoute = createRoute({
  component: lazyPage(() => import('@/components/library/library'), 'Library'),
  getParentRoute: () => chatRoute,
  loader: () => openLibrary(queryClient),
  path: '/library',
  validateSearch: (search) => librarySearchSchema.parse(search),
});

const scheduledRoute = createRoute({
  component: lazyPage(
    () => import('@/components/scheduled/scheduled'),
    'Scheduled'
  ),
  getParentRoute: () => chatRoute,
  loader: () => readySoon([loadOnce(queryClient, schedulesQueryOptions)]),
  path: '/scheduled',
});

const projectsRoute = createRoute({
  component: lazyPage(
    () => import('@/components/projects/projects'),
    'Projects'
  ),
  getParentRoute: () => chatRoute,
  path: '/projects',
});

const projectRoute = createRoute({
  component: lazyPage(() => import('@/components/projects/project'), 'Project'),
  getParentRoute: () => chatRoute,
  params: {
    parse: ({ projectId }) => ({ projectId: positiveId(projectId) }),
  },
  loader: ({ params }) =>
    readySoon([
      loadProjectChats(params.projectId),
      loadOnce(queryClient, pinsQueryOptions),
    ]),
  path: '/projects/$projectId',
});

const conversationRoute = createRoute({
  component: ConversationPage,
  getParentRoute: () => chatRoute,
  gcTime: 0,
  params: {
    parse: ({ id }) => ({ id: positiveId(id) }),
  },
  loader: async ({ location, params }) => {
    const { at } = conversationSearchSchema.parse(location.search);

    await Promise.allSettled([
      openConversation(queryClient, params.id, at),
      loadWords(),
    ]);
  },
  path: '/c/$id',
  preloadGcTime: 0,
  validateSearch: (search) => conversationSearchSchema.parse(search),
});

const appRoute = createRoute({
  component: lazyPage(
    () => import('@/components/artifacts/artifact-page'),
    'ArtifactPage'
  ),
  getParentRoute: () => chatRoute,
  params: {
    parse: ({ artifactId, conversationId }) => ({
      artifactId: artifactIdParam(artifactId),
      conversationId: positiveId(conversationId),
    }),
  },
  path: '/apps/$conversationId/$artifactId',
});

const documentRoute = createRoute({
  component: lazyPage(
    () => import('@/components/documents/document-page'),
    'DocumentPage'
  ),
  getParentRoute: () => chatRoute,
  params: {
    parse: ({ conversationId, uploadId }) => {
      if (!z.uuid().safeParse(uploadId).success) {
        throw notFound();
      }

      return { conversationId: positiveId(conversationId), uploadId };
    },
  },
  path: '/documents/$conversationId/$uploadId',
});

const settingsRoute = createRoute({
  component: lazyPage(
    () => import('@/components/settings/settings'),
    'Settings'
  ),
  getParentRoute: () => rootRoute,
  validateSearch: (search) => settingsSearchSchema.parse(search),
  loaderDeps: ({ search }) => ({ section: search.section }),
  loader: ({ deps }) => openSettings(queryClient, deps.section),
  path: '/settings',
});

const welcomeRoute = createRoute({
  component: lazyPage(() => import('@/components/welcome/welcome'), 'Welcome'),
  errorComponent: LeaveWelcome,
  getParentRoute: () => rootRoute,
  loader: () =>
    readySoon([
      loadOnce(queryClient, inviterQueryOptions),
      loadOnce(queryClient, connectorsQueryOptions),
      loadOnce(queryClient, connectorServicesQueryOptions),
      loadOnce(queryClient, profileQueryOptions),
    ]),
  path: '/welcome',
  validateSearch: (search) => welcomeSearchSchema.parse(search),
});

const handoffSearchSchema = z.object({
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
  validateSearch: (search) => handoffSearchSchema.parse(search),
});

function TerminalPage() {
  const { challenge } = terminalRoute.useSearch();

  return challenge ? (
    <TerminalSignIn challenge={challenge} />
  ) : (
    <Navigate replace to='/' />
  );
}

const terminalRoute = createRoute({
  component: TerminalPage,
  getParentRoute: () => rootRoute,
  path: '/terminal',
  validateSearch: (search) => handoffSearchSchema.parse(search),
});

const connectSearchSchema = z.object({
  request: z.string().optional().catch(undefined),
});

function ConnectPage() {
  const { request } = connectRoute.useSearch();

  return request ? (
    <ConnectAgent request={request} />
  ) : (
    <Navigate replace to='/' />
  );
}

const connectRoute = createRoute({
  component: ConnectPage,
  getParentRoute: () => rootRoute,
  path: '/connect',
  validateSearch: (search) => connectSearchSchema.parse(search),
});

function SetPasswordPage() {
  const token = useLocation({ select: ({ hash }) => hash });

  return token ? (
    <SetPassword onDone={() => window.location.replace('/')} token={token} />
  ) : (
    <Navigate replace to='/' />
  );
}

const setPasswordRoute = createRoute({
  component: SetPasswordPage,
  getParentRoute: () => rootRoute,
  path: '/set-password',
});

const DocsPage = lazyPage(() => import('@/components/docs/docs'), 'Docs');

function useDocsPath() {
  return useLocation({
    select: ({ pathname }) => pathname.slice('/docs/'.length),
  });
}

function DocsRoute() {
  return <DocsPage path={useDocsPath()} />;
}

function DocsPending() {
  return <DocsLoading path={useDocsPath()} />;
}

const docsRoute = createRoute({
  component: DocsRoute,
  getParentRoute: () => rootRoute,
  loader: () => {
    void DocsPage.preload?.();
    void loadWords().catch(() => undefined);
  },
  path: '/docs/$',
  pendingComponent: DocsPending,
});

const changelogRoute = createRoute({
  component: lazyPage(
    () => import('@/components/changelog/changelog'),
    'Changelog'
  ),
  getParentRoute: () => rootRoute,
  path: '/changelog',
  pendingComponent: ChangelogLoading,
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
    documentRoute,
  ]),
  askRoute,
  changelogRoute,
  connectRoute,
  desktopRoute,
  docsRoute,
  setPasswordRoute,
  settingsRoute,
  terminalRoute,
  welcomeRoute,
]);

export const router = createRouter({
  defaultErrorComponent: ErrorPage,
  defaultPreload: 'intent',
  defaultPreloadDelay: 80,
  defaultViewTransition: pageTransition(),
  history: homeScreenHistory(),
  routeTree,
});

router.subscribe('onBeforeNavigate', ({ fromLocation, pathChanged }) => {
  if (pathChanged && fromLocation?.pathname === welcomeRoute.to) {
    void leaveWelcome(queryClient);
  }
});

declare module '@tanstack/react-router' {
  interface HistoryState {
    visit?: number;
    write?: number;
  }

  interface Register {
    router: typeof router;
  }
}
