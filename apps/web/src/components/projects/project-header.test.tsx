import '@/index.css';
import { Toaster } from '@/components/ui/sonner';
import { useAddProjectFiles } from '@/lib/data/project-files';
import { type ListedProject, useProjects } from '@/lib/data/projects';
import { renderWithRouter, sent, stubFetch } from '@/test/helpers';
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

function dropFiles(...names: string[]) {
  const dataTransfer = new DataTransfer();

  for (const name of names) {
    dataTransfer.items.add(new File([name], name, { type: 'text/plain' }));
  }

  document
    .querySelector('h1')
    ?.dispatchEvent(new DragEvent('drop', { bubbles: true, dataTransfer }));
}

async function header(
  project: ListedProject,
  onAdd?: (name: string) => Promise<Response>
) {
  const fetch = stubFetch((url, init) => {
    if (onAdd && init?.method === 'POST' && typeof init.body === 'string') {
      return onAdd(JSON.parse(init.body).name);
    }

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
    const uploads = useAddProjectFiles(7);

    return (
      <ProjectDrop onFiles={uploads.add}>
        <ProjectHeader
          onRename={() => undefined}
          project={project}
          uploads={uploads}
        />
        <Toaster />
      </ProjectDrop>
    );
  }

  const { screen } = await renderWithRouter(Root);

  await expect.element(screen.getByRole('heading')).toBeVisible();

  const writes = () => sent(fetch, 'DELETE', 'PATCH', 'POST', 'PUT');

  return { screen, writes };
}

function LiveHeader() {
  const projects = useProjects();
  const uploads = useAddProjectFiles(7);

  const project = projects.data?.projects[0];

  return project ? (
    <ProjectHeader
      onRename={() => undefined}
      project={project}
      uploads={uploads}
    />
  ) : null;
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

test('a half-finished instruction draft gives way to a newer version of the project', async () => {
  let instructions = 'foo';

  stubFetch(({ pathname }) =>
    Response.json(
      pathname === '/api/projects'
        ? { projects: [{ ...empty, instructions }] }
        : { files: [], project: { ...empty, instructions } }
    )
  );

  const { client, screen } = await renderWithRouter(LiveHeader);

  const open = screen.getByRole('button', { name: 'Instructions' });
  const field = screen.getByRole('textbox', { name: 'Instructions' });

  await open.click();
  await field.fill('bar');
  await userEvent.keyboard('{Escape}');
  await open.click();

  await expect.element(field).toHaveValue('bar');

  await userEvent.keyboard('{Escape}');

  instructions = 'baz';

  await client.refetchQueries();
  await open.click();

  await expect.element(field).toHaveValue('baz');
});

test('files are added by choosing or dropping, and removed after confirming', async () => {
  const { screen, writes } = await header({ ...empty, files: 1 });

  await userEvent.upload(
    screen.getByLabelText('Project files'),
    new File(['a'], 'b.txt', { type: 'text/plain' })
  );

  await expect.poll(() => writes().length).toBe(1);

  dropFiles('d.txt');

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
      JSON.stringify({ name: 'd.txt', text: 'd.txt' }),
    ],
    ['DELETE', '/api/projects/7/files/2', undefined],
  ]);
});

function added(...names: string[]) {
  return names.map((name) => [
    'POST',
    '/api/projects/7/files',
    JSON.stringify({ name, text: name }),
  ]);
}

test('files dropped during an upload wait their turn, and a failed one stops no others', async () => {
  const held = Promise.withResolvers<void>();

  const { screen, writes } = await header(empty, async (name) => {
    await held.promise;

    return name === 'baz'
      ? Response.json({}, { status: 201 })
      : Response.json({ error: `no ${name}` }, { status: 400 });
  });

  dropFiles('foo');

  await expect.poll(writes).toEqual(added('foo'));

  dropFiles('bar', 'baz', 'qux');

  await new Promise((resolve) => setTimeout(resolve, 100));

  expect(writes()).toEqual(added('foo'));

  held.resolve();

  await expect.poll(writes).toEqual(added('foo', 'bar', 'baz', 'qux'));
  await expect.element(screen.getByText('no foo')).toBeVisible();
  await expect.element(screen.getByText('no bar')).toBeVisible();
  await expect.element(screen.getByText('no qux')).toBeVisible();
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
