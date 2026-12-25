import { TooltipProvider } from '@/components/ui/tooltip';
import { fetchedPaths, renderWithQuery, stubFetch } from '@/test/helpers';
import { QueryClient } from '@tanstack/react-query';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { expect, test } from 'vitest';

import { PinnedSection, ProjectsSection } from './sidebar-sections';

function renderSection(section: ReactNode) {
  const router = createRouter({
    history: createMemoryHistory(),
    routeTree: createRootRoute({
      component: () => <TooltipProvider>{section}</TooltipProvider>,
    }),
  });

  return renderWithQuery(
    <RouterProvider router={router} />,
    new QueryClient({ defaultOptions: { queries: { retry: false } } })
  );
}

function pin(id: number, title: string) {
  return {
    id,
    pinned: true,
    projectId: null,
    running: false,
    title,
    unread: false,
    waiting: false,
  };
}

test('a sidebar list that fails to load can be retried', async () => {
  const state = { failing: true };

  stubFetch(() =>
    state.failing
      ? new Response(null, { status: 500 })
      : Response.json({
          chats: [],
          projects: [{ chats: 0, id: 1, instructions: '', name: 'foo' }],
          runs: [],
          waiting: [],
        })
  );

  const { screen } = await renderSection(
    <ProjectsSection
      onAll={() => undefined}
      onProject={() => undefined}
      selected={undefined}
    />
  );

  await expect
    .element(screen.getByRole('alert'))
    .toHaveTextContent('Couldn’t load projects.');

  state.failing = false;

  await screen.getByRole('button', { name: 'Retry' }).click();

  await expect.element(screen.getByText('foo')).toBeVisible();
  await expect.element(screen.getByRole('alert')).not.toBeInTheDocument();
});

test('pinned chats stay listed when a refresh fails', async () => {
  const state = { failing: false };

  stubFetch(() =>
    state.failing
      ? new Response(null, { status: 500 })
      : Response.json({ conversations: [pin(1, 'foo')], next: null })
  );

  const { client, screen } = await renderSection(
    <PinnedSection selected={undefined} />
  );

  await expect.element(screen.getByRole('link', { name: 'foo' })).toBeVisible();

  state.failing = true;

  await client.invalidateQueries({ queryKey: ['conversations'] });

  await new Promise((resolve) => setTimeout(resolve, 100));

  await expect.element(screen.getByRole('link', { name: 'foo' })).toBeVisible();
  await expect.element(screen.getByRole('alert')).not.toBeInTheDocument();
});

test('a next page that fails waits for a retry', async () => {
  const state = { failing: true };

  const fetch = stubFetch(({ searchParams }) => {
    if (!searchParams.has('cursor')) {
      return Response.json({ conversations: [pin(1, 'foo')], next: 'bar' });
    }

    return state.failing
      ? new Response(null, { status: 500 })
      : Response.json({ conversations: [pin(2, 'baz')], next: null });
  });

  const { screen } = await renderSection(
    <PinnedSection selected={undefined} />
  );

  await expect
    .element(screen.getByRole('alert'))
    .toHaveTextContent('Couldn’t load more pinned chats.');

  await new Promise((resolve) => setTimeout(resolve, 100));

  expect(
    fetchedPaths(fetch).filter((path) => path.includes('cursor=bar')).length
  ).toBe(1);

  state.failing = false;

  await screen.getByRole('button', { name: 'Retry' }).click();

  await expect.element(screen.getByRole('link', { name: 'baz' })).toBeVisible();
});
