import { Conversation } from '@/components/chat/conversation';
import { NewChat } from '@/components/home/new-chat';
import { SearchProvider } from '@/components/search/search';
import { BudgetAlert } from '@/components/settings/budget';
import { LoadError } from '@/components/shared/load-error';
import { loadMarkdown } from '@/components/shared/markdown';
import { ErrorPage } from '@/components/shell/error-page';
import { SignIn } from '@/components/shell/sign-in';
import { Updates } from '@/components/shell/updates';
import { Workspace } from '@/components/shell/workspace';
import { artifactIdParam } from '@/lib/data/artifacts';
import { authClient, useUser } from '@/lib/data/auth';
import { prefetchSidebar } from '@/lib/data/conversations';
import { modelsQueryOptions } from '@/lib/data/models';
import {
  preferencesQueryOptions,
  useStoredPreferences,
} from '@/lib/data/preferences';
import { projectsQueryOptions } from '@/lib/data/projects';
import { queryClient } from '@/lib/data/query-client';
import { settingsSearchSchema } from '@/lib/data/settings';
import { Alerts } from '@/lib/feel/alerts';
import { useThemeClass } from '@/lib/feel/theme';
import { setStorageUser } from '@/lib/storage';
import { defaultPreferences } from '@lab/server/schemas';
import {
  Navigate,
  Outlet,
  createRootRoute,
  createRoute,
  lazyRouteComponent,
  createRouter,
  notFound,
} from '@tanstack/react-router';
import { z } from 'zod';

function Root() {
  const session = authClient.useSession();

  if (session.isPending) {
    return null;
  }

  if (!session.data && session.error) {
    return (
      <main className='flex min-h-svh items-center justify-center bg-background p-6'>
        <LoadError onRetry={() => session.refetch()} subject='Lab' />
      </main>
    );
  }

  if (!session.data) {
    return <SignIn />;
  }

  const { id } = session.data.user;

  return <SignedIn key={id} userId={id} />;
}

function SignedIn({ userId }: { userId: string }) {
  setStorageUser(userId);

  useStoredPreferences();
  useThemeClass();

  return (
    <SearchProvider>
      <Outlet />
      <Updates />
      <BudgetAlert />
      <Alerts />
    </SearchProvider>
  );
}

function NewChatPage() {
  const { people } = newChatRoute.useSearch();

  return <NewChat key={people?.join()} people={people} user={useUser()} />;
}

function ConversationPage() {
  const { id } = conversationRoute.useParams();
  const { agent } = conversationRoute.useSearch();
  const navigate = conversationRoute.useNavigate();

  return (
    <Conversation
      key={id}
      agent={agent}
      id={id}
      onAgent={(next) => void navigate({ search: { agent: next } })}
    />
  );
}

const conversationSearchSchema = z.object({
  agent: z.number().int().positive().optional().catch(undefined),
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
    const [, preferences] = await Promise.allSettled([
      queryClient.query({ ...modelsQueryOptions, staleTime: 'static' }),
      queryClient.query({ ...preferencesQueryOptions, staleTime: 'static' }),
      queryClient.query(projectsQueryOptions),
    ]);

    await prefetchSidebar(
      queryClient,
      preferences.status === 'fulfilled'
        ? preferences.value.chatSort
        : defaultPreferences.chatSort
    );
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
  path: '/library',
});

const scheduledRoute = createRoute({
  component: lazyRouteComponent(
    () => import('@/components/scheduled/scheduled'),
    'Scheduled'
  ),
  getParentRoute: () => chatRoute,
  path: '/scheduled',
});

const projectRoute = createRoute({
  component: lazyRouteComponent(
    () => import('@/components/projects/project'),
    'Project'
  ),
  getParentRoute: () => chatRoute,
  path: '/projects/$projectId',
});

const conversationRoute = createRoute({
  component: ConversationPage,
  getParentRoute: () => chatRoute,
  loader: () => loadMarkdown().catch(() => undefined),
  params: {
    parse: ({ id }) => ({ id: positiveId(id) }),
    stringify: ({ id }) => ({ id: String(id) }),
  },
  path: '/c/$id',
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
  path: '/settings',
  validateSearch: (search) => settingsSearchSchema.parse(search),
});

const routeTree = rootRoute.addChildren([
  chatRoute.addChildren([
    newChatRoute,
    libraryRoute,
    scheduledRoute,
    projectRoute,
    conversationRoute,
    appRoute,
  ]),
  settingsRoute,
]);

export const router = createRouter({
  defaultErrorComponent: ErrorPage,
  routeTree,
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
