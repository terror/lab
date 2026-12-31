import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import {
  beforeAll,
  beforeEach,
  expect,
  setDefaultTimeout,
  test,
} from 'bun:test';
import {
  chmod,
  copyFile,
  mkdir,
  mkdtemp,
  realpath,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { signIn, signInAdmin } from '../test/auth';
import { answered, call, chat, send, settle } from '../test/client';
import { script, toolCall } from '../test/models';
import { env } from './env';
import { saveWorkspace } from './models/models';

const BUILD_MS = 300_000;

setDefaultTimeout(30_000);

const cli = join(import.meta.dir, '../../cli');

const ORIGIN = 'http://localhost:3000';

let admin = new Headers();

let folder = '';

beforeAll(async () => {
  const build = Bun.spawnSync(['cargo', 'build', '--locked'], { cwd: cli });

  expect(build.exitCode, build.stderr.toString()).toBe(0);

  const server = Bun.serve({
    fetch: (request) => send(request),
    idleTimeout: 0,
    port: 0,
  });

  folder = await realpath(await mkdtemp(join(tmpdir(), 'lab-cli-')));

  await mkdir(join(folder, 'backups'));
  await mkdir(join(folder, 'bin'));
  await copyFile(join(cli, 'target/debug/lab'), join(folder, 'lab'));

  await writeFile(
    join(folder, '.env'),
    `LAB_ADMIN_EMAIL=foo@example.com\nLAB_ORIGIN=${ORIGIN}\nLAB_PORT=${server.port}\nLAB_VERSION=foo\n`
  );

  await writeFile(
    join(folder, 'bin/docker'),
    `#!/bin/sh
shift 4
[ "$1" = lab ] || exec df -Pk /
shift
exec bun '${join(import.meta.dir, 'terminal.ts')}' "$@"
`
  );

  await chmod(join(folder, 'bin/docker'), 0o755);

  return () => server.stop(true);
}, BUILD_MS);

beforeEach(async () => {
  admin = await signInAdmin();
});

async function lab(
  argv: string[],
  { input = '', variables = {} }: { input?: string; variables?: object } = {}
) {
  const child = Bun.spawn([join(folder, 'lab'), ...argv], {
    env: {
      ...process.env,
      PATH: `${join(folder, 'bin')}:${process.env.PATH}`,
      ...variables,
    },
    stderr: 'pipe',
    stdin: new Blob([input]),
    stdout: 'pipe',
  });

  const [code, stderr, stdout] = await Promise.all([
    child.exited,
    new Response(child.stderr).text(),
    new Response(child.stdout).text(),
  ]);

  return { code, stderr, stdout };
}

async function output(...input: Parameters<typeof lab>) {
  const { code, stderr, stdout } = await lab(...input);

  expect({ code, stderr }).toEqual({ code: 0, stderr });

  return stdout;
}

async function problem(...argv: string[]) {
  const { code, stderr } = await lab(argv);

  expect(code).toBe(1);

  return stderr;
}

async function sessions() {
  return (await call(admin, 'GET', '/auth/list-sessions')).body.length;
}

function cells(text: string) {
  return text
    .trimEnd()
    .split('\n')
    .map((line) => line.split(/ {2,}/));
}

test('asking prints the answer and can carry on in the same chat', async () => {
  script(fauxAssistantMessage('bar'), fauxAssistantMessage('qux'));

  const first = await output(['ask', 'foo']);

  const [, id = ''] = /\/c\/(\d+)\n$/.exec(first) ?? [];

  const second = await output(['ask', '--chat', id, 'baz', '-'], {
    input: 'bob',
  });

  await settle();

  expect({ first, read: await output(['chats', 'read', id]), second }).toEqual({
    first: `bar\n\n${ORIGIN}/c/${id}\n`,
    read: `You: foo\n\nLab: bar\n\nYou: baz\n\nbob\n\nLab: qux\n\n${ORIGIN}/c/${id}\n`,
    second: `qux\n\n${ORIGIN}/c/${id}\n`,
  });
});

test('asking says why there is no answer', async () => {
  script(
    fauxAssistantMessage('', { errorMessage: 'bar', stopReason: 'error' })
  );

  expect(await problem('ask', 'foo')).toBe(
    'error: Lab couldn’t finish the answer: bar\n'
  );
});

test('asking stops when Lab has a question', async () => {
  script(toolCall('ask_user', { options: ['bar', 'baz'], question: 'foo' }));

  const asked = await problem('ask', 'foo');

  const [, id = ''] = /\/c\/(\d+)\n$/.exec(asked) ?? [];

  await output(['chats', 'delete', id]);

  expect(asked).toBe(
    `error: Lab has a question. Answer it at ${ORIGIN}/c/${id}\n`
  );
});

test('chats can be listed, searched and deleted', async () => {
  const id = await chat(admin, { content: 'corge' });

  await call(admin, 'PATCH', `/conversations/${id}`, { title: 'foo' });

  const listed = await output(['chats', '--limit', '1']);

  const found = await output(['search', 'corge']);

  await output(['chats', 'delete', String(id)]);

  expect({
    found: cells(found),
    left: await output(['search', 'corge']),
    listed: cells(listed),
  }).toEqual({
    found: [
      ['Chat', 'Title', 'Match'],
      [String(id), 'foo', 'corge'],
    ],
    left: 'No chats match\n',
    listed: [
      ['Chat', 'Title'],
      [String(id), 'foo', 'New'],
    ],
  });
});

test('people can be invited, given a link, limited and removed', async () => {
  Object.assign(env, { GOOGLE_CLIENT_ID: undefined });

  const member = 'baz@example.com';

  await signIn({ email: member, emailVerified: true });

  const invited = await output(['people', 'invite', 'bar@example.com']);

  const own = await output(['people', 'link'], {
    variables: { GOOGLE_CLIENT_ID: undefined },
  });

  const list = await output(['people']);

  expect({
    invited: invited.replace(/#\S+/, '#'),
    limited: await output(['people', 'limit', member, '1234.5']),
    list: cells(list).find(([email]) => email === 'bar@example.com'),
    own: own.replace(/#.+\n$/, '#'),
    removed: await output(['people', 'remove', 'bar@example.com']),
    restored: await output(['people', 'restore', member]),
    unknown: await problem('people', 'suspend', 'bar@example.com'),
  }).toEqual({
    invited: `Invited bar@example.com. Send them this link, which works for 7 days:\n${ORIGIN}/set-password#\n\nThis link opens only on the computer Lab runs on. To let others in, give Lab an address first, then make a new link: https://github.com/terror/lab/blob/master/docs/running/address.md\n`,
    limited: `${member} can spend $1,234.50 a month\n`,
    list: ['bar@example.com', 'Invited'],
    own: `Open this link to choose a password. It works for 7 days:\n${ORIGIN}/set-password#`,
    removed: 'Canceled the invite for bar@example.com\n',
    restored: `${member} can use Lab again\n`,
    unknown:
      'error: bar@example.com isn’t in that list. Run `./lab people` to see who is.\n',
  });
});

test('Google sign-in has no password links', async () => {
  expect(await problem('people', 'link')).toBe(
    'error: People sign in to this Lab with Google, not a password\n'
  );
});

test('providers ask for what they need and the default model can change', async () => {
  const connected = await output(['providers', 'connect', 'exa'], {
    input: 'foo\n',
  });

  const listed = await output(['providers']);

  const model = 'vercel-ai-gateway/anthropic/claude-haiku-5.5';

  await output(['models', 'default', model]);

  const models = await output(['models']);

  await saveWorkspace({ defaultModel: null });

  expect({
    connected,
    disconnected: await output(['providers', 'disconnect', 'exa']),
    listed: cells(listed),
    usual: cells(models).find((row) => row.at(-1) === 'Default')?.[0],
  }).toEqual({
    connected: 'Connected Exa\n',
    disconnected: 'Disconnected Exa\n',
    listed: [
      ['Provider', 'Name', 'For'],
      ['exa', 'Exa', 'Web search', 'Connected'],
    ],
    usual: model,
  });
});

test('testing a local model needs it to exist', async () => {
  expect(await problem('models', 'test', 'local/foo')).toBe(
    'error: Model not found\n'
  );
});

test('scheduled tasks can be paused, resumed and run', async () => {
  script(
    toolCall(
      'schedule_create',
      {
        cron: '0 9 * * *',
        description: 'bar',
        prompt: 'baz',
        title: 'foo',
      },
      'bob'
    ),
    fauxAssistantMessage('qux'),
    fauxAssistantMessage('quux')
  );

  await answered(admin, [['bob', 'approved']]);

  const { body } = await call(admin, 'GET', '/schedules');

  const id = String(body.tasks[0].id);

  const paused = await output(['schedules', 'pause', id]);

  const listed = await output(['schedules']);

  const resumed = await output(['schedules', 'resume', id]);

  const ran = await output(['schedules', 'run', id]);

  await settle();

  expect({ listed: cells(listed).at(-1), paused, ran, resumed }).toEqual({
    listed: [id, 'foo', 'bar', 'Paused'],
    paused: 'Paused foo\n',
    ran: 'Started foo\n',
    resumed: 'Resumed foo\n',
  });
});

test('status, usage and doctor read what the server sends', async () => {
  await chat(admin, { content: 'foo' });

  const status = await output(['status']);

  const usage = await output(['usage', '--days', '1']);

  const { code, stderr, stdout } = await lab(['doctor']);

  expect({
    code,
    doctor: stdout.split('\n')[0],
    stderr,
    status: cells(status).map(([name]) => name),
    usage: cells(usage)[0],
  }).toEqual({
    code: 1,
    doctor: 'ok       Lab is running',
    status: [
      'Version',
      'Address',
      'Default model',
      'People',
      'Spent this month',
      'Last backup',
    ],
    stderr: expect.stringMatching(/^error: Found \d problems?\n$/),
    usage: ['Model', 'Answers', 'Tokens in', 'Tokens out', 'Cost'],
  });
});

test('sessions end with the command', async () => {
  const before = await sessions();

  await output(['chats']);

  expect(await sessions()).toBe(before);
});
