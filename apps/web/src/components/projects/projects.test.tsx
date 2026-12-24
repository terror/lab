import { renderWithQuery, requestUrl, stubFetch } from '@/test/helpers';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from '@tanstack/react-router';
import { expect, test } from 'vitest';

import { Projects } from './projects';

test('every project shows its chats and what is happening in it', async () => {
  const project = { chats: 1, files: 0, instructions: '', memories: 0 };

  stubFetch((url) =>
    Response.json(
      requestUrl(url).pathname === '/api/projects'
        ? {
            projects: [
              { ...project, id: 1, name: 'foo' },
              { ...project, chats: 2, id: 2, name: 'bar' },
              { ...project, id: 3, name: 'baz' },
              { ...project, chats: 0, id: 4, name: 'qux' },
            ],
          }
        : {
            chats: [
              { id: 5, projectId: 1 },
              { id: 6, projectId: 3 },
            ],
            runs: [{ id: 7, projectId: 2 }],
            waiting: [{ id: 8, projectId: 1 }],
          }
    )
  );

  const router = createRouter({
    history: createMemoryHistory(),
    routeTree: createRootRoute({ component: Projects }),
  });

  const { screen } = await renderWithQuery(<RouterProvider router={router} />);

  await expect
    .poll(() =>
      screen
        .getByRole('link')
        .elements()
        .map((link) => [link.getAttribute('href'), link.textContent])
    )
    .toEqual([
      ['/projects/1', 'Needs youfoo1 chat'],
      ['/projects/2', 'Runningbar2 chats'],
      ['/projects/3', 'Unreadbaz1 chat'],
      ['/projects/4', 'qux0 chats'],
    ]);
});
