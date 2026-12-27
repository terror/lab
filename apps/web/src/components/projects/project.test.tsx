import { renderWithQuery, stubFetch } from '@/test/helpers';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';

import { Project } from './project';

test('a failed upload stays with its project', async () => {
  const project = { chats: 0, files: 0, instructions: '', memories: 0 };

  stubFetch(({ pathname }, init) =>
    pathname === '/api/projects' && init?.method === 'GET'
      ? Response.json({
          projects: [
            { ...project, id: 1, name: 'foo' },
            { ...project, id: 2, name: 'bar' },
          ],
        })
      : Response.json({ error: 'baz' }, { status: 400 })
  );

  const root = createRootRoute();

  const chat = createRoute({ getParentRoute: () => root, id: 'chat' });

  const page = createRoute({
    component: Project,
    getParentRoute: () => chat,
    params: { parse: ({ projectId }) => ({ projectId: Number(projectId) }) },
    path: '/projects/$projectId',
  });

  const router = createRouter({
    history: createMemoryHistory({ initialEntries: ['/projects/1'] }),
    routeTree: root.addChildren([chat.addChildren([page])]),
  });

  const { screen } = await renderWithQuery(<RouterProvider router={router} />);

  await userEvent.upload(
    screen.getByLabelText('Project files'),
    new File(['qux'], 'qux.txt', { type: 'text/plain' })
  );

  const error = screen.getByText('baz', { exact: true });

  await expect.element(error).toBeVisible();

  router.history.push('/projects/2');

  await expect
    .element(screen.getByRole('heading', { name: 'bar' }))
    .toBeVisible();
  await expect.element(error).not.toBeInTheDocument();
});
