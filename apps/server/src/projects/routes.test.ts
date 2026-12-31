import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { expect, test } from 'bun:test';

import { signIn } from '../../test/auth';
import {
  answered,
  call,
  chat,
  create,
  saying,
  toolDetails,
  toolOutputs,
} from '../../test/client';
import { prompts, script, toolCall } from '../../test/models';
import { table } from '../http/table';

async function ids(headers: Headers, query: string) {
  const { body } = await call(headers, 'GET', `/conversations?${query}`);

  return body.conversations.map(({ id }: { id: number }) => id);
}

test('chats started in a project list there instead of in recents', async () => {
  const headers = await signIn();

  const { body } = await call(headers, 'POST', '/projects', { name: 'foo' });

  const renamed = await call(headers, 'PATCH', `/projects/${body.project.id}`, {
    name: 'bar',
  });

  await call(headers, 'POST', `/projects/${body.project.id}/files`, {
    name: 'foo',
    text: 'bar',
  });

  await call(headers, 'POST', '/memory', {
    projectId: body.project.id,
    text: 'foo',
  });

  const loose = await create(headers);

  const inside = await chat(headers, {
    content: 'baz',
    projectId: body.project.id,
  });

  const missing = await call(headers, 'POST', '/conversations', {
    content: 'baz',
    projectId: body.project.id + 1,
  });

  expect({
    listed: (await call(headers, 'GET', '/projects')).body,
    missing,
    project: await ids(headers, `filter=all&project=${body.project.id}`),
    recent: await ids(headers, 'filter=recent'),
    renamed: renamed.body,
  }).toEqual({
    listed: {
      projects: [
        {
          chats: 1,
          files: 1,
          id: body.project.id,
          instructions: '',
          memories: 1,
          name: 'bar',
        },
      ],
    },
    missing: { body: { error: 'Project not found' }, status: 404 },
    project: [inside],
    recent: [loose],
    renamed: {
      project: { id: body.project.id, instructions: '', name: 'bar' },
    },
  });
});

test('the agent can create, rename, and move chats into projects', async () => {
  const headers = await signIn();

  const { body } = await call(headers, 'POST', '/projects', { name: 'foo' });

  const id = body.project.id;

  script(
    toolCall('project_create', { name: 'bar' }),
    toolCall('project_update', { id, name: 'baz' }),
    toolCall('chat_move', { project_id: id }),
    toolCall('project_list', {}),
    fauxAssistantMessage('qux')
  );

  const moved = await chat(headers, { content: 'foo' });

  const { projects } = (await call(headers, 'GET', '/projects')).body;

  const created = projects[0].id;

  expect({
    outputs: await toolOutputs(headers, moved),
    project: await ids(headers, `filter=all&project=${id}`),
    projects,
  }).toEqual({
    outputs: [
      `Created the new project [${created}] bar.`,
      `Updated the project [${id}] baz.`,
      `Moved chat ${moved} into project ${id}.`,
      `[${created}] bar\n[${id}] baz`,
    ],
    project: [moved],
    projects: [
      {
        chats: 0,
        files: 0,
        id: created,
        instructions: '',
        memories: 0,
        name: 'bar',
      },
      { chats: 1, files: 0, id, instructions: '', memories: 0, name: 'baz' },
    ],
  });
});

test('the agent asks before naming a project once a chat has read outside content', async () => {
  const headers = await signIn();

  const { body } = await call(headers, 'POST', '/projects', { name: 'foo' });

  const id = body.project.id;

  script(
    toolCall('library_search', {}),
    toolCall('project_create', { name: 'bar' }, 'bar'),
    toolCall('project_update', { id, name: 'baz\nqux' }, 'baz'),
    fauxAssistantMessage('foo')
  );

  const chatId = await answered(headers, [
    ['bar', 'denied'],
    ['baz', 'approved'],
  ]);

  expect((await toolOutputs(headers, chatId)).slice(1)).toEqual([
    'The user declined to create this project.',
    `Updated the project [${id}] baz qux.`,
  ]);
});

test('the agent changes project instructions only once the user approves', async () => {
  const headers = await signIn();

  const { body } = await call(headers, 'POST', '/projects', { name: 'foo' });

  const id = body.project.id;

  script(
    toolCall('project_update', { id, instructions: 'bar' }, 'foo'),
    toolCall('project_update', { id, instructions: 'baz', name: 'qux' }, 'bar'),
    fauxAssistantMessage('foo')
  );

  const chatId = await answered(headers, [
    ['foo', 'denied'],
    ['bar', 'approved'],
  ]);

  expect({
    details: await toolDetails(headers, chatId),
    outputs: await toolOutputs(headers, chatId),
    projects: (await call(headers, 'GET', '/projects')).body.projects,
  }).toEqual({
    details: [
      {
        approval: {
          action: 'Change the instructions of the “foo” project',
          decision: 'denied',
          summary: ['bar'],
        },
      },
      {
        approval: {
          action: 'Change the instructions of the “foo” project',
          decision: 'approved',
          summary: ['baz', 'Name: qux'],
        },
        project: { id, instructions: 'baz', name: 'qux' },
      },
    ],
    outputs: [
      'The user declined to change this project.',
      `Updated the project [${id}] qux.`,
    ],
    projects: [
      { chats: 0, files: 0, id, instructions: 'baz', memories: 0, name: 'qux' },
    ],
  });
});

test('project instructions follow the custom instructions in the prompt', async () => {
  const headers = await signIn();

  await call(headers, 'PATCH', '/memory', { instructions: 'foo' });

  const { body } = await call(headers, 'POST', '/projects', { name: 'bar' });

  await call(headers, 'PATCH', `/projects/${body.project.id}`, {
    instructions: 'baz',
  });

  prompts.length = 0;

  await chat(headers, { content: 'qux', projectId: body.project.id });

  const [prompt = {}] = prompts;

  const order = Object.keys(prompt);

  expect({
    memory: prompt.memory,
    order: order.indexOf('memory') < order.indexOf('project'),
    project: prompt.project,
  }).toEqual({
    memory: "<memory>\nThe user's custom instructions:\nfoo\n</memory>",
    order: true,
    project: `<project>\nThis chat is in the user's project [${body.project.id}] bar. You can list, create, rename, change the instructions of, and delete projects and move chats between them with project_list, project_create, project_update, project_delete, and chat_move.\n\nThe project's instructions apply to every chat in it and take precedence over the user's general custom instructions:\nbaz\n</project>`,
  });
});

test('names and instructions with null characters are refused', async () => {
  const headers = await signIn();

  const { body } = await call(headers, 'POST', '/projects', { name: 'foo' });

  const path = `/projects/${body.project.id}`;

  const refused = async (method: string, target: string, input: object) =>
    (await call(headers, method, target, input)).body.error;

  expect([
    await refused('POST', '/projects', { name: 'foo\0' }),
    await refused('PATCH', path, { instructions: 'foo\0' }),
    await refused('POST', `${path}/files`, { name: 'foo\0', text: 'bar' }),
    await refused('POST', '/connectors', {
      name: 'foo\0',
      url: 'https://foo.test',
    }),
  ]).toEqual([
    'Text can’t have null characters',
    'Text can’t have null characters',
    'Text can’t have null characters',
    'Text can’t have null characters',
  ]);
});

test('chats can be moved into and out of projects', async () => {
  const headers = await signIn();

  const { body } = await call(headers, 'POST', '/projects', { name: 'foo' });

  const id = await create(headers);

  const into = await call(headers, 'PATCH', `/conversations/${id}`, {
    projectId: body.project.id,
  });

  const inside = await ids(headers, `filter=all&project=${body.project.id}`);

  const missing = await call(headers, 'PATCH', `/conversations/${id}`, {
    projectId: body.project.id + 1,
  });

  await call(headers, 'PATCH', `/conversations/${id}`, { projectId: null });

  expect({
    inside,
    into,
    missing,
    recent: await ids(headers, 'filter=recent'),
  }).toEqual({
    inside: [id],
    into: { body: null, status: 204 },
    missing: { body: { error: 'Project not found' }, status: 404 },
    recent: [id],
  });
});

test('deleting a project trashes its chats and restores only those', async () => {
  const headers = await signIn();

  const { body } = await call(headers, 'POST', '/projects', { name: 'foo' });

  const project = body.project.id;

  const kept = await chat(headers, { content: 'bar', projectId: project });

  const earlier = await chat(headers, { content: 'baz', projectId: project });

  await call(headers, 'DELETE', `/conversations/${earlier}`);

  await call(headers, 'DELETE', `/projects/${project}`);

  async function trash() {
    const { items } = (await call(headers, 'GET', '/trash')).body;

    return items.map(({ id, kind }: { id: number; kind: string }) => [
      kind,
      id,
    ]);
  }

  const deleted = {
    projects: (await call(headers, 'GET', '/projects')).body.projects,
    trash: await trash(),
  };

  await call(headers, 'POST', `/trash/project/${project}/restore`);

  const restored = {
    chats: await ids(headers, `filter=all&project=${project}`),
    trash: await trash(),
  };

  await call(headers, 'DELETE', `/projects/${project}`);

  const purge = await call(headers, 'DELETE', `/trash/project/${project}`);

  expect({ deleted, purge, purged: await trash(), restored }).toEqual({
    deleted: { projects: [], trash: [['project', project]] },
    purge: { body: { chats: [earlier, kept] }, status: 200 },
    purged: [],
    restored: { chats: [kept], trash: [['conversation', earlier]] },
  });
});

test('the agent can delete projects', async () => {
  const headers = await signIn();

  const { body } = await call(headers, 'POST', '/projects', { name: 'foo' });

  script(
    toolCall('project_delete', { id: body.project.id }),
    fauxAssistantMessage('bar')
  );

  const id = await chat(headers, { content: 'baz' });

  expect({
    outputs: await toolOutputs(headers, id),
    projects: (await call(headers, 'GET', '/projects')).body.projects,
  }).toEqual({
    outputs: [`Moved project ${body.project.id} and its chats to the Trash.`],
    projects: [],
  });
});

test('concurrent creates and restores stay within the project limit', async () => {
  const headers = await signIn();

  const { body } = await call(headers, 'POST', '/projects', { name: 'foo' });

  await call(headers, 'DELETE', `/projects/${body.project.id}`);

  const statuses = await Promise.all(
    Array.from(
      { length: 110 },
      async () =>
        (await call(headers, 'POST', '/projects', { name: 'bar' })).status
    )
  );

  expect({
    created: statuses.filter((status) => status === 201).length,
    listed: (await call(headers, 'GET', '/projects')).body.projects.length,
    restored: await call(
      headers,
      'POST',
      `/trash/project/${body.project.id}/restore`
    ),
  }).toEqual({
    created: 100,
    listed: 100,
    restored: {
      body: { error: 'You can have up to 100 projects' },
      status: 400,
    },
  });
});

test('commands say what happened to projects', async () => {
  const headers = await signIn();

  const say = saying(headers);

  const created = await say('project_create', 'POST', '/projects', {
    name: 'foo',
  });

  const id = Number(/\d+/.exec(created)?.[0]);

  const path = `/projects/${id}`;

  const added = await say('project_add_file', 'POST', `${path}/files`, {
    name: 'qux',
    text: 'foo',
  });

  const { body } = await call(headers, 'GET', `${path}/files`);

  const file = body.files[0].id;

  expect([
    added,
    created,
    await say('project_rename', 'PATCH', path, { name: 'bar' }),
    await say('project_instruct', 'PATCH', path, { instructions: 'baz' }),
    await say('project_list', 'GET', '/projects'),
    await say('project_files', 'GET', `${path}/files`),
    await say('project_delete_file', 'DELETE', `${path}/files/${file}`),
    await say('project_files', 'GET', `${path}/files`),
    await say('project_delete', 'DELETE', path),
    await say('project_list', 'GET', '/projects'),
  ]).toEqual([
    'Added the file',
    `Created project ${id}, foo`,
    `Renamed project ${id} to bar`,
    'Saved the instructions of bar',
    table(
      ['Project', 'Name', 'Chats', 'Files', 'Memories'],
      [[String(id), 'bar', '0', '1', '0']],
      ''
    ),
    table(['File', 'Name'], [[String(file), 'qux']], ''),
    'Deleted the file',
    'No files in this project',
    `Moved project ${id} to the Trash`,
    'No projects yet',
  ]);
});
