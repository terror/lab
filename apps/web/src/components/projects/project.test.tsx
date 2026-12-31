import '@/index.css';
import { listedChat, renderWithRouter, sent, stubFetch } from '@/test/helpers';
import { QueryClient } from '@tanstack/react-query';
import { expect, test } from 'vitest';

import { Project } from './project';

function openProject(replies: Record<string, () => object>) {
  const fetch = stubFetch(({ pathname }) =>
    Response.json(
      replies[pathname]?.() ?? {
        chats: [],
        conversations: [],
        default: null,
        models: [],
        next: null,
        pins: [],
        runs: [],
        waiting: [],
      }
    )
  );

  return {
    fetch,
    rendered: renderWithRouter(Project, {
      client: new QueryClient({
        defaultOptions: { queries: { retry: false } },
      }),
      path: '/projects/7',
      route: '/projects/$projectId',
    }),
  };
}

const project = {
  chats: 2,
  files: 0,
  id: 7,
  instructions: '',
  memories: 0,
  name: 'foo',
};

test('a project lists a chat under Now or under Chats, never both', async () => {
  const { rendered } = openProject({
    '/api/conversations': () => ({
      conversations: [listedChat(1, 'bar'), listedChat(2, 'baz')],
      next: null,
    }),
    '/api/conversations/unread': () => ({
      chats: [{ id: 1, preview: 'qux', projectId: 7, title: 'bar' }],
      runs: [],
      waiting: [],
    }),
    '/api/projects': () => ({ projects: [project] }),
  });

  const { screen } = await rendered;

  await expect
    .poll(() =>
      screen
        .getByRole('navigation', { name: 'Project chats' })
        .getByRole('link')
        .elements()
        .map((link) => link.getAttribute('href'))
    )
    .toEqual(['/c/2']);

  expect(
    screen
      .getByRole('link')
      .elements()
      .filter((link) => link.getAttribute('href') === '/c/1')
  ).toHaveLength(1);
});

test('a project is renamed from its menu', async () => {
  let name = 'foo';

  const { fetch, rendered } = openProject({
    '/api/projects': () => ({ projects: [{ ...project, name }] }),
    '/api/projects/7': () => {
      name = 'bar';

      return { project: { ...project, name } };
    },
  });

  const { screen } = await rendered;

  await screen.getByRole('button', { name: 'Options for foo' }).click();
  await screen.getByRole('menuitem', { name: 'Rename' }).click();

  const field = screen.getByRole('textbox', { name: 'Name' });

  await expect.element(field).toHaveValue('foo');

  await field.fill('bar');
  await screen.getByRole('button', { name: 'Save' }).click();

  await expect
    .element(screen.getByRole('heading', { name: 'bar' }))
    .toBeVisible();
  await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument();

  expect(sent(fetch, 'PATCH')).toEqual([
    ['PATCH', '/api/projects/7', JSON.stringify({ name: 'bar' })],
  ]);
});

test('a project that can’t load can be tried again, and one that is gone says so', async () => {
  let failing = true;

  const { rendered } = openProject({
    '/api/projects': () => {
      if (failing) {
        throw new Error('foo');
      }

      return { projects: [] };
    },
  });

  const { screen } = await rendered;

  const retry = screen.getByRole('button', { name: 'Retry' });

  await expect.element(retry).toBeVisible();

  failing = false;

  await retry.click();

  await expect
    .element(screen.getByText('This project isn’t available'))
    .toBeVisible();
});
