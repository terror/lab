import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { templates } from '@lab/harness';
import { expect, test } from 'bun:test';

import { signIn } from '../../test/auth';
import {
  artifactChat,
  branch,
  call,
  chat,
  entries,
  saying,
  settle,
  toolOutputs,
} from '../../test/client';
import { prompts, script, toolCall } from '../../test/models';
import { table } from '../http/table';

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

test('commands list, rename and delete apps', async () => {
  const headers = await signIn();

  const say = saying(headers);

  const list = async () => say('app_list', 'GET', '/library/apps');

  const empty = await list();

  script(
    toolCall('artifact_create', {
      content: '<p>foo</p>',
      id: 'bar',
      title: 'Baz',
    }),
    fauxAssistantMessage('qux')
  );

  const id = await chat(headers, { content: 'foo' });

  const path = `/conversations/${id}/artifacts/bar`;

  const home = async () => {
    const { body } = await call(headers, 'GET', '/conversations/home');

    return body.apps.length;
  };

  expect([
    empty,
    await say('app_rename', 'PATCH', path, { title: 'Quux' }),
    await list(),
    await say('app_add_home', 'PUT', `${path}/home`),
    await home(),
    await say('app_remove_home', 'DELETE', `${path}/home`),
    await home(),
    await say('app_remove_home', 'DELETE', `${path}/home`),
    await say('app_leave', 'POST', `${path}/leave`),
    await say('app_delete', 'DELETE', path),
    await say('app_delete', 'DELETE', path),
    await list(),
  ]).toEqual([
    'No apps yet',
    'Renamed bar',
    table(['Chat', 'App', 'Title', ''], [[String(id), 'bar', 'Quux', '']], ''),
    'Added bar to your home screen',
    1,
    'Took bar off your home screen',
    0,
    '{"error":"This app isn’t on your home screen"}',
    '{"error":"You can only leave an app someone shared with you on its own"}',
    'Deleted bar',
    '{"error":"App not found"}',
    'No apps yet',
  ]);
});

test('commands show earlier versions of an app, go back to one and copy it', async () => {
  const headers = await signIn();

  script(
    toolCall('artifact_create', {
      content: '<p>foo</p>',
      id: 'bar',
      title: 'Baz',
    }),
    toolCall('artifact_update', {
      edits: [{ new: 'qux', old: 'foo' }],
      id: 'bar',
    }),
    fauxAssistantMessage('quux')
  );

  const id = await chat(headers, { content: 'foo' });

  const say = saying(headers);

  const path = `/conversations/${id}/artifacts/bar`;

  const versions = async () =>
    (await say('app_versions', 'GET', `${path}/versions`))
      .split('\n')
      .map((line) => line.replace(/\d{4}-.+ UTC/, 'then').split(/ {2,}/));

  const before = await versions();

  const back = await say('app_go_back', 'POST', `${path}/versions/1/restore`);

  const after = await versions();

  const missing = await say(
    'app_go_back',
    'POST',
    `${path}/versions/9/restore`
  );

  const copied = await say('app_copy', 'POST', `${path}/copy`);

  const [, copy] = /into the new chat (\d+)$/.exec(copied) ?? [];

  expect({
    after,
    back,
    before,
    copy: (await call(headers, 'GET', `/conversations/${copy}`)).status,
    missing,
  }).toEqual({
    after: [
      ['Version', 'Made', 'Name'],
      ['3', 'then', 'Baz (now)'],
      ['2', 'then', 'Baz'],
      ['1', 'then', 'Baz'],
    ],
    back: 'bar is back to version 1',
    before: [
      ['Version', 'Made', 'Name'],
      ['2', 'then', 'Baz (now)'],
      ['1', 'then', 'Baz'],
    ],
    copy: 200,
    missing: '{"error":"Version not found"}',
  });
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
    toolCall('artifact_update', {
      content: '<i>foo</i>',
      edits: [{ new: 'qux', old: 'qux' }],
      id: 'baz',
    }),
    toolCall('artifact_update', { content: '<i>foo</i>', id: 'baz' }),
    toolCall('artifact_read', { id: 'baz' }),
    toolCall('artifact_read', { find: 'FOO', id: 'baz' }),
    toolCall('artifact_read', { find: 'qux', id: 'baz' }),
    toolCall('artifact_update', {
      edits: [{ new: 'qux', old: '<i>foo</b>' }],
      id: 'baz',
    }),
    fauxAssistantMessage('done')
  );

  const id = await chat(headers, { content: 'foo' });

  expect(await toolOutputs(headers, id)).toEqual([
    'Showed the artifact "Baz" (baz, version 1, 30 characters) to the user.',
    'Updated the artifact "Baz" (baz) to version 2, 30 characters.',
    'Edit 1 must match exactly once, but its old text matches 2 times.',
    'Pass either edits or content, not both. To replace the whole document, call this again with content and leave edits out.',
    'Updated the artifact "Baz" (baz) to version 3, 10 characters.',
    '"Baz" version 3, 10 characters:\n\n<i>foo</i>',
    '"Baz" version 3, 10 characters:\n\nFrom character 0:\n\n<i>foo</i>',
    '"Baz" version 3, 10 characters:\n\nNothing in it matches "qux".',
    'Edit 1 must match exactly once, but its old text matches 0 times. The closest text is:\n\n<i>foo</i>',
  ]);
});

test('the prompt explains artifacts once', async () => {
  const headers = await signIn();

  prompts.length = 0;

  await chat(headers, { content: 'foo' });

  const [prompt = {}] = prompts;

  expect(prompt.artifacts).toEqual(
    `<artifacts>\n${templates.artifacts}\n</artifacts>`
  );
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

  const [created, updated] = (await entries(headers, id)).filter(
    ({ model }) => model?.[0]?.role === 'assistant'
  );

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
    branch(headers, id, { entryId, kind: 'retry' });

  const first = await retry(created?.id);

  const second = await retry(updated?.id);

  expect([
    await toolOutputs(headers, first),
    await toolOutputs(headers, second),
  ]).toEqual([
    ['Showed the artifact "Baz" (bar, version 1, 10 characters) to the user.'],
    [
      'Showed the artifact "Baz" (bar, version 1, 10 characters) to the user.',
      '"Baz" version 1, 10 characters:\n\n<p>foo</p>',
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
    now: {
      chat: true,
      content: '<p>foo</p>',
      guest: false,
      kit: 1,
      owned: true,
      title: 'Baz',
      version: 3,
    },
    second: {
      chat: true,
      content: '<p>qux</p>',
      guest: false,
      kit: 1,
      owned: true,
      title: 'Bob',
      version: 2,
    },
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
    copy: {
      chat: true,
      content: '<p>qux</p>',
      guest: false,
      kit: 1,
      owned: true,
      title: 'Foo',
      version: 2,
    },
    original: {
      chat: true,
      content: '<p>foo</p>',
      guest: false,
      kit: 1,
      owned: true,
      title: 'Foo',
      version: 1,
    },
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
    chat: true,
    content: tweakable(5),
    guest: false,
    kit: 1,
    owned: true,
    title: 'Baz',
    version: 2,
  });
});

async function problems(content: string, ...updates: string[]) {
  const headers = await signIn();

  script(
    toolCall('artifact_create', { content, id: 'foo', title: 'Foo' }),
    ...updates.map((update) =>
      toolCall('artifact_update', { content: update, id: 'foo' })
    ),
    fauxAssistantMessage('bar')
  );

  const outputs = await toolOutputs(
    headers,
    await chat(headers, { content: 'foo' })
  );

  return outputs.map((output) => output?.split('\n').slice(3) ?? []);
}

test('a new app that breaks or ignores the theme is sent back with what to fix', async () => {
  expect(
    await problems(
      `<style>p{color:#fff;background:#000000;border-color:rgb(1,2,3);font-family:foo}</style><img src="https://example.com/foo.png"><i data-lucide="foo"></i><script type="application/json" id="lab-tweaks">[{}]</script><script>localStorage.foo = 1; alert('bar');</script>`
    )
  ).toEqual([
    [
      '- The lab-tweaks list is not valid, so its controls do not show.',
      '- It loads something from the network, which is blocked. Put it inline.',
      '- It uses browser storage, which fails here. Use lab.store.',
      '- It opens a browser dialog, which is blocked. Use a dialog element.',
      '- These icons do not exist: foo.',
      '- It writes its own colors. Unless it is a game or the user asked for that look, use the theme variables, so it also works in dark mode.',
      '- It sets a font. Leave the font out, unless the user asked for one.',
    ],
  ]);
});

test('character codes and ids are not colors', async () => {
  expect(
    await problems(
      '<style>#add, #bad p {} #dad {}</style><p>&#8217;&#8220;&#8221;</p>'
    )
  ).toEqual([[]]);
});

test('apps can inherit fonts', async () => {
  expect(await problems('<style>p{font-family: inherit}</style>')).toEqual([
    [],
  ]);
});

test('styles can’t load pictures from the network, but scripts can read addresses', async () => {
  expect([
    await problems(
      '<style>p{background:url(https://example.com/foo.png)}</style>'
    ),
    await problems("<script>new URL('https://example.com/foo');</script>"),
  ]).toEqual([
    [
      [
        '- It loads something from the network, which is blocked. Put it inline.',
      ],
    ],
    [[]],
  ]);
});

test('an edit that breaks an app is sent back once', async () => {
  const broken = '<script>let foo = ;</script>';

  expect(await problems('<p>foo</p>', broken, broken)).toEqual([
    [],
    ['- A script does not parse: Unexpected ;.'],
    [],
  ]);
});

test('the example app has nothing to fix', async () => {
  const example = /```html\n([^]*?)\n```/.exec(templates.artifacts)?.[1] ?? '';

  expect(await problems(example)).toEqual([[]]);
});
