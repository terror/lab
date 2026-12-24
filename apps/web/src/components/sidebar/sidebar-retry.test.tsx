import { TooltipProvider } from '@/components/ui/tooltip';
import { renderWithQuery, stubFetch } from '@/test/helpers';
import { QueryClient } from '@tanstack/react-query';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from '@tanstack/react-router';
import { expect, test } from 'vitest';

import { ProjectsSection } from './sidebar-sections';

test('a sidebar list that fails to load can be retried', async () => {
  const state = { failing: true };

  stubFetch(() =>
    state.failing
      ? new Response(null, { status: 500 })
      : Response.json({
          projects: [{ chats: 0, id: 1, instructions: '', name: 'foo' }],
        })
  );

  const router = createRouter({
    history: createMemoryHistory(),
    routeTree: createRootRoute({
      component: () => (
        <TooltipProvider>
          <ProjectsSection
            onAll={() => undefined}
            onProject={() => undefined}
            selected={undefined}
          />
        </TooltipProvider>
      ),
    }),
  });

  const { screen } = await renderWithQuery(
    <RouterProvider router={router} />,
    new QueryClient({ defaultOptions: { queries: { retry: false } } })
  );

  await expect
    .element(screen.getByRole('alert'))
    .toHaveTextContent('Couldn’t load projects.');

  state.failing = false;

  await screen.getByRole('button', { name: 'Retry' }).click();

  await expect.element(screen.getByText('foo')).toBeVisible();
  await expect.element(screen.getByRole('alert')).not.toBeInTheDocument();
});
