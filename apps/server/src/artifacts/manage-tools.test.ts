import { fauxAssistantMessage, fauxToolCall } from '@earendil-works/pi-ai';
import { expect, test } from 'bun:test';

import {
  answered,
  artifactChat,
  call,
  chat,
  settle,
  toolDetails,
  toolOutputs,
} from '../../test/client';
import { script, toolCall } from '../../test/models';
import { person, status } from '../../test/people';

async function using(
  headers: Headers,
  ...calls: ReturnType<typeof toolCall>[]
) {
  script(...calls, fauxAssistantMessage('done'));

  return toolOutputs(headers, await chat(headers, { content: 'foo' }));
}

test('Lab renames an app, copies it and goes back to an earlier version from another chat', async () => {
  const { headers } = await person();

  const id = await artifactChat(headers);

  await settle(id);

  const app = { chat: id, id: 'bar' };

  const path = `/conversations/${id}/artifacts/bar`;

  script(
    toolCall('artifact_update', { content: '<p>qux</p>', id: 'bar' }),
    fauxAssistantMessage('done')
  );

  await call(headers, 'POST', `/conversations/${id}/messages`, {
    content: 'foo',
  });
  await settle(id);

  const [renamed, listed, restored, again, missing, copied] = await using(
    headers,
    toolCall('artifact_rename', { ...app, title: 'Foo' }),
    toolCall('artifact_versions', app),
    fauxAssistantMessage(
      [
        fauxToolCall('artifact_restore', { ...app, version: 1 }),
        fauxToolCall('artifact_rename', { ...app, title: 'Bob' }),
      ],
      { stopReason: 'toolUse' }
    ),
    toolCall('artifact_restore', { ...app, version: 9 }),
    toolCall('artifact_copy', app)
  );

  const copy = Number(/new chat, (\d+)/.exec(copied ?? '')?.[1]);

  const read = async (target: string) => {
    const { content, title, version } = (await call(headers, 'GET', target))
      .body;

    return { content, title, version };
  };

  const at = '0000-00-00T00:00Z';

  expect({
    again,
    copied,
    copy: await read(`/conversations/${copy}/artifacts/bar`),
    listed: listed?.replaceAll(/\d{4}-\d\d-\d\dT\d\d:\d\dZ/g, at).split('\n'),
    missing,
    original: await read(path),
    renamed,
    restored,
  }).toEqual({
    again: 'Renamed "Baz" (bar) to "Bob".',
    copied: `Copied "Bob" (bar) to its own new chat, ${copy}. The copy has nothing saved yet.`,
    copy: { content: '<p>foo</p>', title: 'Bob', version: 1 },
    listed: [
      `version 2: "Foo", 10 characters, ${at}`,
      `version 1: "Baz", 10 characters, ${at}`,
    ],
    missing: '"Bob" has no version 9.',
    original: { content: '<p>foo</p>', title: 'Bob', version: 3 },
    renamed: 'Renamed "Baz" (bar) to "Foo".',
    restored: 'Brought back version 1 of "Baz" (bar) as version 3.',
  });
});

test('Lab can copy an app someone shared, but not change it or see its versions', async () => {
  const [owner, member] = await Promise.all([person(), person()]);

  const id = await artifactChat(owner.headers);

  await settle(id);

  await call(
    owner.headers,
    'PUT',
    `/conversations/${id}/artifacts/bar/people`,
    {
      people: [member.id],
    }
  );

  const app = { chat: id, id: 'bar' };

  const [copied, ...refused] = await using(
    member.headers,
    toolCall('artifact_copy', app),
    toolCall('artifact_rename', { ...app, title: 'Foo' }),
    toolCall('artifact_restore', { ...app, version: 1 }),
    toolCall('artifact_versions', app),
    toolCall('artifact_copy', { id: 'bar' }),
    toolCall('artifact_delete', app),
    toolCall('artifact_share', { ...app, people: ['foo'], shared: true }),
    toolCall('artifact_move', app)
  );

  expect([copied?.replace(/\d+/, '1'), ...refused]).toEqual([
    'Copied "Baz" (bar) to its own new chat, 1. The copy has nothing saved yet.',
    `"Baz" is someone else's, so only they can change it.`,
    `"Baz" is someone else's, so only they can change it.`,
    `The versions of "Baz" can't be opened.`,
    'No artifact has the id "bar".',
    `"Baz" is someone else's, so only they can change it.`,
    `"Baz" is someone else's, so only they can change it.`,
    `"Baz" is someone else's, so only they can change it.`,
  ]);
});

test('Lab shares an app and deletes it only once its owner approves', async () => {
  const [owner, member] = await Promise.all([person(), person()]);

  const id = await artifactChat(owner.headers);

  await settle(id);

  const app = { chat: id, id: 'bar' };

  const ask = async (name: string, args: object, value: string) => {
    script(
      toolCall(name, { ...app, ...args }, 'qux'),
      fauxAssistantMessage('done')
    );

    const asked = await answered(owner.headers, [['qux', value]]);

    return {
      details: (await toolDetails(owner.headers, asked))[0],
      output: (await toolOutputs(owner.headers, asked))[0],
      status: await status(
        member.headers,
        'GET',
        `/conversations/${id}/artifacts/bar`
      ),
    };
  };

  const people = [member.name.toUpperCase()];

  const summary = [
    'They can use the app and change what’s saved in it. They get your changes to it too, but can’t see its chat.',
  ];

  const action = `Share “Baz” with ${member.name}`;

  const gone = [
    'Everything saved in it will be permanently deleted too, for everyone who uses it.',
  ];

  expect([
    await ask('artifact_share', { people, shared: true }, 'denied'),
    await ask('artifact_share', { people, shared: true }, 'approved'),
    await ask('artifact_share', { people, shared: false }, 'approved'),
    await ask('artifact_delete', {}, 'denied'),
    await ask('artifact_delete', {}, 'approved'),
  ]).toEqual([
    {
      details: { approval: { action, decision: 'denied', summary } },
      output: 'The user declined to change who it is shared with.',
      status: 404,
    },
    {
      details: {
        approval: { action, decision: 'approved', summary },
        app: { id: 'bar', people: [member.name], title: 'Baz' },
      },
      output: `"Baz" (bar) is shared with ${member.name}.`,
      status: 200,
    },
    {
      details: {
        approval: {
          action: `Stop sharing “Baz” with ${member.name}`,
          decision: 'approved',
          summary: [
            'They lose the app, unless its chat is shared with them too. What they saved in it stays.',
          ],
        },
        app: { id: 'bar', people: [], title: 'Baz' },
      },
      output: '"Baz" (bar) is not shared with anyone.',
      status: 404,
    },
    {
      details: {
        approval: {
          action: 'Delete “Baz” forever',
          decision: 'denied',
          summary: gone,
        },
      },
      output: 'The user declined to delete it.',
      status: 404,
    },
    {
      details: {
        approval: {
          action: 'Delete “Baz” forever',
          decision: 'approved',
          summary: gone,
        },
        app: { id: 'bar', title: 'Baz' },
      },
      output: 'Permanently deleted "Baz" (bar).',
      status: 404,
    },
  ]);

  expect(
    await status(owner.headers, 'GET', `/conversations/${id}/artifacts/bar`)
  ).toBe(404);
});

test('Lab moves an app into a project and out of it', async () => {
  const { headers } = await person();

  const id = await artifactChat(headers);

  await settle(id);

  const { project } = (
    await call(headers, 'POST', '/projects', { name: 'foo' })
  ).body;

  const app = { chat: id, id: 'bar' };

  const pinned = async () =>
    (await call(headers, 'GET', '/conversations/pins')).body.pins.map(
      ({ projectId }: { projectId: number }) => projectId
    );

  const moved = await using(
    headers,
    toolCall('artifact_move', { ...app, project_id: project.id }),
    toolCall('artifact_move', { ...app, project_id: project.id + 1000 })
  );

  const inside = await pinned();

  const out = await using(headers, toolCall('artifact_move', app));

  expect({ inside, moved, out, outside: await pinned() }).toEqual({
    inside: [project.id],
    moved: ['"Baz" (bar) is in the project "foo".', 'No project has that id.'],
    out: ['"Baz" (bar) is not in a project.'],
    outside: [],
  });
});
