import { fauxAssistantMessage, fauxToolCall } from '@earendil-works/pi-ai';
import { expect, test } from 'bun:test';

import {
  artifactChat,
  call,
  chat,
  settle,
  toolOutputs,
} from '../../test/client';
import { script, toolCall } from '../../test/models';
import { person } from '../../test/people';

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
    toolCall('artifact_copy', { id: 'bar' })
  );

  expect([copied?.replace(/\d+/, '1'), ...refused]).toEqual([
    'Copied "Baz" (bar) to its own new chat, 1. The copy has nothing saved yet.',
    `"Baz" is someone else's, so only they can change it.`,
    `"Baz" is someone else's, so only they can change it.`,
    `The versions of "Baz" can't be opened.`,
    'No artifact has the id "bar".',
  ]);
});
