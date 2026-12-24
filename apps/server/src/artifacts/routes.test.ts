import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { appGuide } from '@lab/harness/app-kit';
import { expect, test } from 'bun:test';

import { signIn } from '../../test/auth';
import {
  artifactChat,
  call,
  chat,
  settle,
  toolOutputs,
} from '../../test/client';
import { prompts, script, toolCall } from '../../test/models';

test('artifacts are shown once per id', async () => {
  const headers = await signIn();

  const artifact = { content: '<p>foo</p>', id: 'bar', title: 'Baz' };

  script(
    toolCall('artifact_create', artifact),
    toolCall('artifact_create', artifact),
    fauxAssistantMessage('qux')
  );

  const id = await chat(headers, { content: 'foo' });

  expect(await toolOutputs(headers, id)).toEqual([
    'Showed the artifact "Baz" (bar, version 1, 10 characters) to the user.',
    'An artifact with the id "bar" already exists.',
  ]);
});

test('artifacts are updated by unique edits or rewrites and read back', async () => {
  const headers = await signIn();

  script(
    toolCall('artifact_create', {
      content: '<p>foo</p><p>foo</p><b>bar</b>',
      id: 'baz',
      title: 'Baz',
    }),
    toolCall('artifact_update', {
      edits: [{ new: 'qux', old: 'bar' }],
      id: 'baz',
    }),
    toolCall('artifact_update', {
      edits: [{ new: 'qux', old: 'foo' }],
      id: 'baz',
    }),
    toolCall('artifact_update', { content: '<i>foo</i>', id: 'baz' }),
    toolCall('artifact_read', { id: 'baz' }),
    fauxAssistantMessage('done')
  );

  const id = await chat(headers, { content: 'foo' });

  expect(await toolOutputs(headers, id)).toEqual([
    'Showed the artifact "Baz" (baz, version 1, 30 characters) to the user.',
    'Updated the artifact "Baz" (baz) to version 2, 30 characters.',
    'Edit 1 must match exactly once, but its old text matches 2 times.',
    'Updated the artifact "Baz" (baz) to version 3, 10 characters.',
    '"Baz" version 3:\n\n<i>foo</i>',
  ]);
});

test('the prompt explains artifacts once', async () => {
  const headers = await signIn();

  prompts.length = 0;

  await chat(headers, { content: 'foo' });

  const [prompt = {}] = prompts;

  expect(prompt.artifacts).toEqual(`<artifacts>\n${appGuide}\n</artifacts>`);
});

test('a retried reply starts from the artifacts it had before it', async () => {
  const headers = await signIn();

  const id = await artifactChat(headers);

  script(
    toolCall('artifact_update', { content: '<p>bar</p>', id: 'bar' }),
    fauxAssistantMessage('baz')
  );

  await call(headers, 'POST', `/conversations/${id}/messages`, {
    content: 'qux',
  });

  await settle(id);

  const { body } = await call(
    headers,
    'GET',
    `/conversations/${id}/entries?order=ascending`
  );

  const [created, updated] = (
    body.items as { id: number; model?: { role: string }[] }[]
  ).filter(({ model }) => model?.[0]?.role === 'assistant');

  script(
    toolCall('artifact_create', {
      content: '<p>qux</p>',
      id: 'bar',
      title: 'Baz',
    }),
    fauxAssistantMessage('qux'),
    toolCall('artifact_read', { id: 'bar' }),
    fauxAssistantMessage('qux')
  );

  const retry = (entryId?: number) =>
    call(headers, 'POST', `/conversations/${id}/branches`, {
      entryId,
      kind: 'retry',
    });

  const { body: first } = await retry(created?.id);

  await settle(first.id);

  const { body: second } = await retry(updated?.id);

  await settle(second.id);

  expect([
    await toolOutputs(headers, first.id),
    await toolOutputs(headers, second.id),
  ]).toEqual([
    ['Showed the artifact "Baz" (bar, version 1, 10 characters) to the user.'],
    [
      'Showed the artifact "Baz" (bar, version 1, 10 characters) to the user.',
      '"Baz" version 1:\n\n<p>foo</p>',
    ],
  ]);
});

test('an earlier version of an app opens and comes back as the newest', async () => {
  const headers = await signIn();

  script(
    toolCall('artifact_create', {
      content: '<p>foo</p>',
      id: 'bar',
      title: 'Baz',
    }),
    toolCall('artifact_update', {
      content: '<p>qux</p>',
      id: 'bar',
      title: 'Bob',
    }),
    fauxAssistantMessage('foo')
  );

  const id = await chat(headers, { content: 'foo' });

  const path = `/conversations/${id}/artifacts/bar`;

  const read = async (suffix = '') =>
    (await call(headers, 'GET', `${path}${suffix}`)).body;

  const second = await read();

  const first = await read('/versions/1');

  const restore = (version: number) =>
    call(headers, 'POST', `${path}/versions/${version}/restore`);

  const { status } = await restore(1);

  const missing = await restore(9);

  const { versions } = await read('/versions');

  const { body: library } = await call(headers, 'GET', '/library/apps');

  expect({
    first,
    listed: library.apps.map(({ title }: { title: string }) => title),
    missing: missing.body,
    now: await read(),
    second,
    status,
    versions: versions.map(({ title, version }: Record<string, unknown>) => [
      version,
      title,
    ]),
  }).toEqual({
    first: { content: '<p>foo</p>', kit: 1, title: 'Baz', version: 1 },
    listed: ['Baz'],
    missing: { error: 'Version not found' },
    now: { content: '<p>foo</p>', kit: 1, title: 'Baz', version: 3 },
    second: { content: '<p>qux</p>', kit: 1, title: 'Bob', version: 2 },
    status: 204,
    versions: [
      [3, 'Baz'],
      [2, 'Bob'],
      [1, 'Baz'],
    ],
  });
});

test('an app is renamed without a new version and copied without its data', async () => {
  const headers = await signIn();

  const id = await artifactChat(headers);

  const path = `/conversations/${id}/artifacts/bar`;

  await call(headers, 'PUT', `${path}/state?key=foo`, { value: '1' });
  await call(headers, 'PATCH', path, { title: 'Foo' });

  const { body: copy } = await call(headers, 'POST', `${path}/copy`);

  const copied = `/conversations/${copy.id}/artifacts/bar`;

  await settle();

  script(
    toolCall('artifact_update', {
      edits: [{ new: 'qux', old: 'foo' }],
      id: 'bar',
    }),
    fauxAssistantMessage('baz')
  );

  await call(headers, 'POST', `/conversations/${copy.id}/messages`, {
    content: 'foo',
  });

  await settle(copy.id);

  const read = async (target: string) =>
    (await call(headers, 'GET', target)).body;

  const { apps } = await read('/library/apps');

  expect({
    apps: apps.map((app: Record<string, unknown>) => [
      app.conversationId,
      app.title,
    ]),
    copy: await read(copied),
    original: await read(path),
    saved: await read(`${copied}/state?key=foo`),
    versions: (await read(`${path}/versions`)).versions.length,
  }).toEqual({
    apps: [
      [copy.id, 'Foo'],
      [id, 'Foo'],
    ],
    copy: { content: '<p>qux</p>', kit: 1, title: 'Foo', version: 2 },
    original: { content: '<p>foo</p>', kit: 1, title: 'Foo', version: 1 },
    saved: { value: null },
    versions: 1,
  });
});

function tweakable(value: number) {
  return `<script type="application/json" id="lab-tweaks">${JSON.stringify([
    { label: 'Foo', max: 9, min: 1, name: 'foo', type: 'range', value },
  ])}</script>`;
}

test('an app’s own controls are changed within what they allow', async () => {
  const headers = await signIn();

  script(
    toolCall('artifact_create', {
      content: tweakable(1),
      id: 'bar',
      title: 'Baz',
    }),
    fauxAssistantMessage('qux')
  );

  const id = await chat(headers, { content: 'foo' });

  const path = `/conversations/${id}/artifacts/bar`;

  const change = async (tweaks: Record<string, number | string>) =>
    (await call(headers, 'PATCH', path, { tweaks })).status;

  expect([await change({ foo: 5 }), await change({ foo: 10 })]).toEqual([
    204, 400,
  ]);

  expect((await call(headers, 'GET', path)).body).toEqual({
    content: tweakable(5),
    kit: 1,
    title: 'Baz',
    version: 2,
  });
});
