import { renderWithRouter, sent, stubFetch } from '@/test/helpers';
import { expect, test } from 'vitest';

import { Projects } from './projects';

test('every project shows its chats and what is happening in it', async () => {
  const project = { chats: 1, files: 0, instructions: '', memories: 0 };

  stubFetch(({ pathname }) =>
    Response.json(
      pathname === '/api/projects'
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

  const { screen } = await renderWithRouter(Projects);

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

test('a new project opens once it is made', async () => {
  const fetch = stubFetch((_, init) =>
    Response.json(
      init?.method === 'POST' ? { project: { id: 9 } } : { projects: [] }
    )
  );

  const { router, screen } = await renderWithRouter(Projects);

  await screen.getByRole('button', { name: 'New project' }).click();
  await screen.getByRole('textbox', { name: 'Name' }).fill('foo');
  await screen.getByRole('button', { name: 'Create' }).click();

  await expect.poll(() => router.state.location.pathname).toBe('/projects/9');

  expect(sent(fetch, 'POST')).toEqual([
    ['POST', '/api/projects', JSON.stringify({ name: 'foo' })],
  ]);
});
