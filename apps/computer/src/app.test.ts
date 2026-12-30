import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { openComputers } from './app';

const root = mkdtempSync(join(tmpdir(), 'computer-'));

afterAll(() => rmSync(root, { recursive: true }));

const computers = openComputers({ root, separate: false, token: 'foo' });

async function ask(method: string, path: string, body?: RequestInit['body']) {
  const response = await computers.request(path, {
    body,
    headers: {
      authorization: 'Bearer foo',
      ...(typeof body === 'string' && { 'content-type': 'application/json' }),
    },
    method,
  });

  return { body: await response.text(), status: response.status };
}

async function start(name: string, options: Record<string, unknown>) {
  const { body } = await ask(
    'POST',
    `/computers/${name}/commands`,
    JSON.stringify({ cwd: '.', timeoutMs: 10_000, ...options })
  );

  return `/computers/${name}/commands/${JSON.parse(body).id}`;
}

async function finish(path: string) {
  const { body } = await ask('GET', path);

  const events = body
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line) as { exitCode?: number; output?: string });

  return {
    exitCode: events.at(-1)?.exitCode,
    output: events.map(({ output }) => output ?? '').join(''),
  };
}

test('only requests with the token are answered', async () => {
  const response = await computers.request('/computers/foo');

  expect(response.status).toBe(401);
});

test('commands run in their folder and can be followed again', async () => {
  const command = await start('foo', {
    command: 'pwd; echo $BAR; echo baz >&2; exit 3',
    cwd: 'chats/1',
    env: { BAR: 'bar' },
  });

  const expected = {
    exitCode: 3,
    output: `${(await finish(command)).output.split('\n')[0]}\nbar\nbaz\n`,
  };

  expect(await finish(command)).toEqual(expected);
  expect(expected.output.split('\n')[0]).toEndWith('/foo/chats/1');

  expect(await ask('GET', command.replace('/foo/', '/bar/'))).toEqual({
    body: '',
    status: 404,
  });
});

test('commands stop at their timeout, or when asked', async () => {
  const late = await start('foo', { command: 'sleep 9', timeoutMs: 50 });

  const stopped = await start('foo', { command: 'sleep 9 | cat' });

  await ask('DELETE', stopped);

  const killed = { exitCode: 137, output: '' };

  expect([await finish(late), await finish(stopped)]).toEqual([killed, killed]);
});

test('files can be written, read and removed', async () => {
  const file = '/computers/foo/file?path=bar/baz&limit=2';

  const missing = await ask('GET', file);

  await ask('PUT', file, new TextEncoder().encode('bob'));

  const read = await ask('GET', file);

  const folder = await ask('GET', '/computers/foo/file?path=bar&limit=2');

  await ask('DELETE', file);

  expect({
    folder: folder.status,
    missing,
    read,
    removed: await ask('GET', file),
  }).toEqual({
    folder: 400,
    missing: { body: '', status: 404 },
    read: { body: 'bo', status: 200 },
    removed: { body: '', status: 404 },
  });
});

test('a computer exists from its first use until it is deleted', async () => {
  const look = async () =>
    JSON.parse((await ask('GET', '/computers/bob')).body).computer;

  const before = await look();

  await finish(await start('bob', { command: 'true' }));

  const used = await look();

  await ask('DELETE', '/computers/bob');

  expect({ after: await look(), before, used }).toEqual({
    after: null,
    before: null,
    used: { createdAt: expect.any(String), running: false },
  });
});
