import '@/index.css';
import { Toaster } from '@/components/ui/sonner';
import { useAddProjectFiles } from '@/lib/data/project-files';
import type { ListedProject } from '@/lib/data/projects';
import { renderWithQuery, requestUrl, stubFetch } from '@/test/helpers';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from '@tanstack/react-router';
import { expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';

import { ProjectDrop } from './project-drop';
import { ProjectHeader } from './project-header';

const empty = {
  chats: 0,
  files: 0,
  id: 7,
  instructions: '',
  memories: 0,
  name: 'foo',
};

const memory = {
  chat: null,
  details: 'baz',
  id: 'a',
  project: { id: 7, name: 'foo' },
  text: 'bar',
};

async function header(project: ListedProject) {
  const fetch = stubFetch((url, init) => {
    if (init?.method === 'DELETE' && url.pathname.includes('files')) {
      return new Response(null, { status: 204 });
    }

    if (url.pathname.startsWith('/api/memory')) {
      return Response.json({ memories: [memory] });
    }

    return Response.json({
      files: [{ id: 2, name: 'qux', size: 3, uploadId: null }],
      project,
    });
  });

  function Root() {
    const add = useAddProjectFiles(7);

    return (
      <ProjectDrop onFiles={add.mutate}>
        <ProjectHeader add={add} onRename={() => undefined} project={project} />
        <Toaster />
      </ProjectDrop>
    );
  }

  const router = createRouter({
    history: createMemoryHistory(),
    routeTree: createRootRoute({ component: Root }),
  });

  const { screen } = await renderWithQuery(<RouterProvider router={router} />);

  await expect.element(screen.getByRole('heading')).toBeVisible();

  const writes = () =>
    fetch.mock.calls.flatMap(([url, init]) =>
      init?.method === 'GET'
        ? []
        : [[init?.method, requestUrl(url).pathname, init?.body]]
    );

  return { screen, writes };
}

async function line(project: Partial<ListedProject>) {
  const { screen } = await header({ ...empty, ...project });

  const text = screen.container.querySelector('p')?.textContent;

  await screen.unmount();

  return text;
}

test('the line under a project’s name says what Lab knows', async () => {
  expect([
    await line({}),
    await line({ memories: 1 }),
    await line({ files: 2, instructions: 'bar', memories: 3 }),
  ]).toEqual([
    'Add instructions·Add files',
    '1 memory·Add instructions·Add files',
    'Instructions·2 files·3 memories',
  ]);
});

test('instructions are changed from the line', async () => {
  const { screen, writes } = await header(empty);

  await screen.getByRole('button', { name: 'Add instructions' }).click();
  await screen.getByRole('textbox', { name: 'Instructions' }).fill('bar');
  await screen.getByRole('button', { name: 'Save' }).click();

  await expect
    .poll(writes)
    .toEqual([
      ['PATCH', '/api/projects/7', JSON.stringify({ instructions: 'bar' })],
    ]);
});

test('files are added by choosing or dropping, and removed after confirming', async () => {
  const { screen, writes } = await header({ ...empty, files: 1 });

  await userEvent.upload(
    screen.getByLabelText('Project files'),
    new File(['a'], 'b.txt', { type: 'text/plain' })
  );

  await expect.poll(() => writes().length).toBe(1);

  const dataTransfer = new DataTransfer();

  dataTransfer.items.add(new File(['c'], 'd.txt', { type: 'text/plain' }));

  screen
    .getByRole('heading')
    .element()
    .dispatchEvent(new DragEvent('drop', { bubbles: true, dataTransfer }));

  await expect.poll(() => writes().length).toBe(2);

  await screen.getByRole('button', { name: '1 file' }).click();
  await screen.getByRole('button', { name: 'Remove qux' }).click();
  await screen.getByRole('button', { exact: true, name: 'Remove' }).click();

  await expect.poll(writes).toEqual([
    [
      'POST',
      '/api/projects/7/files',
      JSON.stringify({ name: 'b.txt', text: 'a' }),
    ],
    [
      'POST',
      '/api/projects/7/files',
      JSON.stringify({ name: 'd.txt', text: 'c' }),
    ],
    ['DELETE', '/api/projects/7/files/2', undefined],
  ]);
});

test('a forgotten memory can be undone while its sheet stays open', async () => {
  const { screen, writes } = await header({ ...empty, memories: 1 });

  await screen.getByRole('button', { name: '1 memory' }).click();
  await screen.getByRole('button', { name: 'Forget bar' }).click();
  await userEvent.click(screen.getByText('Undo'));

  await expect.poll(writes).toEqual([
    ['DELETE', '/api/memory/a', undefined],
    [
      'POST',
      '/api/memory',
      JSON.stringify({ details: 'baz', projectId: 7, text: 'bar' }),
    ],
  ]);

  await expect
    .element(screen.getByText('Memories', { exact: true }))
    .toBeVisible();
});
