import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { schema } from '@lab/db';
import {
  beforeAll,
  beforeEach,
  expect,
  setDefaultTimeout,
  test,
} from 'bun:test';
import { eq } from 'drizzle-orm';
import {
  chmod,
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { idOf, signIn, signInAdmin } from '../test/auth';
import { answered, call, chat, send, settle } from '../test/client';
import { script, toolCall } from '../test/models';
import { db } from './core/db';
import { env } from './env';
import { saveWorkspace } from './models/models';

const BUILD_MS = 300_000;

setDefaultTimeout(30_000);

const cli = join(import.meta.dir, '../../cli');

const ORIGIN = 'http://localhost:3000';

let admin = new Headers();

let folder = '';

let server = '';

beforeAll(async () => {
  const build = Bun.spawnSync(['cargo', 'build', '--locked'], { cwd: cli });

  expect(build.exitCode, build.stderr.toString()).toBe(0);

  const listener = Bun.serve({
    fetch: (request) => send(request),
    idleTimeout: 0,
    port: 0,
  });

  server = `http://127.0.0.1:${listener.port}`;

  folder = await realpath(await mkdtemp(join(tmpdir(), 'lab-cli-')));

  await mkdir(join(folder, 'backups'));
  await mkdir(join(folder, 'bin'));
  await copyFile(join(cli, 'target/debug/lab'), join(folder, 'lab'));
  await copyFile(join(cli, 'target/debug/lab'), join(folder, 'bin/lab'));

  await writeFile(
    join(folder, '.env'),
    `LAB_ADMIN_EMAIL=foo@example.com\nLAB_ORIGIN=${ORIGIN}\nLAB_PORT=${listener.port}\nLAB_VERSION=foo\n`
  );

  await writeFile(
    join(folder, 'bin/docker'),
    `#!/bin/sh
[ "$1" != info ] || exec echo /
[ "$2" != ps ] || exec echo lab:foo
shift 4
[ "$1" = lab ] || exec df -Pk /
shift
exec bun '${join(import.meta.dir, 'terminal.ts')}' "$@"
`
  );

  await writeFile(
    join(folder, 'bin/pg_dump'),
    '#!/bin/sh\nprintf foo > "${2#--file=}"\n'
  );

  await chmod(join(folder, 'bin/docker'), 0o755);
  await chmod(join(folder, 'bin/pg_dump'), 0o755);

  return () => listener.stop(true);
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
  return db.$count(
    schema.session,
    eq(schema.session.userId, await idOf(admin))
  );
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
    removed: await output(['people', 'remove', 'bar@example.com', '--yes']),
    restored: await output(['people', 'restore', member]),
    unknown: await problem('people', 'suspend', 'bar@example.com'),
  }).toEqual({
    invited: `Invited bar@example.com. Send them this link, which works for 7 days:\n${ORIGIN}/set-password#\n\nThis link opens only on the computer Lab runs on. To let others in, give Lab an address first, then make a new link: https://github.com/terror/lab/blob/master/docs/running/address.md\n`,
    limited: `${member} can spend $1,234.50 a month\n`,
    list: ['bar@example.com', 'Invited'],
    own: `Open this link to choose a password. It works for 7 days:\n${ORIGIN}/set-password#`,
    removed: 'Canceled the invite for bar@example.com\n',
    restored: `${member} can use Lab again\n`,
    unknown: 'error: Person not found\n',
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

test('doctor checks what is turned on beside Lab', async () => {
  const settings = await readFile(join(folder, '.env'), 'utf8');

  await writeFile(
    join(folder, '.env'),
    `${settings}COMPOSE_PROFILES=searxng\n`
  );

  const { code, stdout } = await lab(['doctor']);

  await writeFile(join(folder, '.env'), settings);

  expect({ code, last: stdout.trimEnd().split('\n').at(-1) }).toEqual({
    code: 1,
    last: 'problem  SearXNG isn’t running. Run `./lab start` to start it, or `./lab searxng off` to do without it.',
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

async function internal(
  storage: string,
  backups: string | undefined,
  ...argv: string[]
) {
  const child = Bun.spawn(
    [process.execPath, join(import.meta.dir, 'terminal.ts'), ...argv],
    {
      env: {
        ...process.env,
        LAB_BACKUP_PATH: backups,
        LAB_STORAGE_PATH: storage,
        PATH: `${join(folder, 'bin')}:${process.env.PATH}`,
        PORT: '1',
      },
      stderr: 'pipe',
      stdout: 'pipe',
    }
  );

  const [code, stderr, stdout] = await Promise.all([
    child.exited,
    new Response(child.stderr).text(),
    new Response(child.stdout).text(),
  ]);

  return { code, stderr, stdout };
}

test('Lab starts without a folder for its chats', async () => {
  const storage = join(folder, 'foo', 'lab.sqlite');

  const nothing = { code: 0, stderr: '', stdout: '' };

  expect([
    await internal(storage, undefined, 'backup', '--before-update'),
    await internal(storage, join(folder, 'bar'), 'backup', '--before-update'),
  ]).toEqual([nothing, nothing]);
});

test('a backup loads none of the code for signing in', async () => {
  const kept = await mkdtemp(join(folder, 'qux-'));

  const listing = join(kept, 'listing.ts');

  await writeFile(
    listing,
    "process.on('exit', () => console.log(Object.keys(require.cache).join('\\n')));"
  );

  const child = Bun.spawn(
    [
      process.execPath,
      '--preload',
      listing,
      join(import.meta.dir, 'terminal.ts'),
      'backup',
    ],
    {
      env: {
        ...process.env,
        LAB_BACKUP_PATH: join(kept, 'backups'),
        LAB_STORAGE_PATH: join(kept, 'lab.sqlite'),
        PATH: `${join(folder, 'bin')}:${process.env.PATH}`,
        PORT: '1',
      },
      stderr: 'ignore',
      stdout: 'pipe',
    }
  );

  const loaded = await new Response(child.stdout).text();

  expect({
    backups: loaded.includes('/src/backups/service.ts'),
    signingIn: loaded.includes('/src/account/'),
  }).toEqual({ backups: true, signingIn: false });
});

test.each(['', '--before-update'])(
  'a restore that was cut off is finished first by backup %s',
  async (option) => {
    const kept = await mkdtemp(join(folder, 'baz-'));

    const storage = join(kept, 'lab.sqlite');

    const backups = join(kept, 'backups');

    const saved = await internal(storage, backups, 'backup');

    const [name = ''] = /\S+Z/.exec(saved.stdout) ?? [];

    await writeFile(storage, 'foo');
    await db.$client.unsafe(`comment on schema public is '${name}'`);

    const { stdout } = await internal(storage, backups, 'backup', option);

    expect({
      line: stdout.split('\n')[0],
      whole: (await readFile(storage, 'latin1')).startsWith('SQLite format 3'),
    }).toEqual({
      line: `Finished going back to ${name}, which had been cut off`,
      whole: true,
    });
  }
);

test('Lab doesn’t start while a restore can’t be finished', async () => {
  const kept = await mkdtemp(join(folder, 'bob-'));

  const storage = join(kept, 'lab.sqlite');

  const backups = join(kept, 'backups');

  const { stdout } = await internal(storage, backups, 'backup');

  const [name = ''] = /\S+Z/.exec(stdout) ?? [];

  await mkdir(`${storage}-shm`);
  await db.$client.unsafe(`comment on schema public is '${name}'`);

  const { code, stderr } = await internal(
    storage,
    backups,
    'backup',
    '--before-update'
  );

  await db.$client`comment on schema public is null`;

  expect({ code, stderr }).toEqual({
    code: 1,
    stderr: expect.stringMatching(
      new RegExp(
        `^error: Could not finish going back to ${name}: .+\\. If the disk is full, free up space, and Lab finishes when it next starts. You can also go back to another backup with \`./lab restore\`\n$`
      )
    ),
  });
});

test('sessions end with the command', async () => {
  const before = await sessions();

  await output(['chats']);

  expect(await sessions()).toBe(before);
});

async function runAway(command: string[]) {
  const child = Bun.spawn(command, {
    env: { HOME: folder },
    stderr: 'pipe',
    stdin: 'pipe',
    stdout: 'pipe',
  });

  let stdout = '';

  for await (const text of child.stdout.pipeThrough(new TextDecoderStream())) {
    stdout += text;

    const [, challenge] = /\?challenge=(\S+)\n[^]*Code: $/.exec(stdout) ?? [];

    if (challenge) {
      const offer = await call(admin, 'POST', '/auth/handoff/offer', {
        challenge,
      });

      void child.stdin.write(`${offer.body.token}\n`);
      await child.stdin.end();
    }
  }

  return { stderr: await new Response(child.stderr).text(), stdout };
}

function away(...argv: string[]) {
  return runAway([join(folder, 'bin/lab'), ...argv]);
}

async function refusal(...argv: string[]) {
  const { stderr } = await away(...argv);

  return stderr.split('\n')[0];
}

test('another computer can use commands that are newer than its `lab`', async () => {
  const { body: list } = await call(admin, 'GET', '/commands');

  const skills = list.commands.find(
    ({ name }: { name: string }) => name === 'skill_list'
  );

  const later = {
    commands: [
      ...list.commands,
      { ...skills, about: 'See the foo', command: ['foo'] },
      { ...skills, command: ['bar'], method: 'BAZ' },
    ],
    version: list.version,
  };

  const newer = Bun.serve({
    fetch: (request) =>
      new URL(request.url).pathname === '/api/commands'
        ? Response.json(later)
        : send(request),
    port: 0,
  });

  try {
    await away('sign-in', `http://127.0.0.1:${newer.port}`);

    const help = (await away('help')).stdout.split('\n');

    const ran = await away('foo');

    const missing = await refusal('bar');

    later.version = list.version + 1;

    expect({
      help: help.slice(help.indexOf('More')).filter(Boolean),
      later: await refusal('foo'),
      missing,
      ran,
    }).toEqual({
      help: ['More', expect.stringMatching(/^ {2}foo {2,}See the foo$/)],
      later: "error: unrecognized subcommand 'foo'",
      missing: "error: unrecognized subcommand 'bar'",
      ran: { stderr: '', stdout: 'No skills yet\n' },
    });
  } finally {
    await away('sign-out');
    await newer.stop(true);
  }
});

test('another computer can sign in, use Lab and sign out', async () => {
  const before = await sessions();

  const signedIn = await away('sign-in', server);

  const status = await away('status');

  const again = await away('sign-in');

  const during = await sessions();

  const help = await away();

  const stop = await away('stop');

  const signedOut = await away('sign-out');

  expect({
    again: again.stdout.split('Code: ')[1],
    during,
    help: help.stdout.split('\n').slice(0, 4),
    left: await away('chats'),
    sessions: await sessions(),
    signedIn: {
      ...signedIn,
      stdout: signedIn.stdout.replace(/challenge=\S+/, ''),
    },
    signedOut,
    status: cells(status.stdout),
    stop,
  }).toEqual({
    again: `Signed in to ${server} as foo@example.com\n`,
    during: before + 1,
    help: [
      'Usage: lab COMMAND',
      '',
      'Run Lab',
      expect.stringContaining('update'),
    ],
    left: {
      stderr:
        'error: Lab isn’t in this folder. To use one on another computer, run `lab sign-in https://lab.example.com` with its address.\n',
      stdout: '',
    },
    sessions: before,
    signedIn: {
      stderr: '',
      stdout: `Open this link in your browser, then paste the code it shows you:\n${server}/terminal?\n\nCode: Signed in to ${server} as foo@example.com\n`,
    },
    signedOut: { stderr: '', stdout: `Signed out of ${server}\n` },
    status: [
      ['Address', server],
      ['Signed in as', 'foo@example.com'],
      ['Default model', expect.any(String)],
    ],
    stop: {
      stderr:
        'error: This works only in the folder Lab is in, on the computer that runs it\n',
      stdout: '',
    },
  });
});

test('a sign-in that is cut off keeps the account', async () => {
  const account = join(folder, '.config/lab/account.json');

  await away('sign-in', server);

  const before = await readFile(account, 'utf8');

  await runAway([
    'sh',
    '-c',
    'ulimit -f 0; exec "$0" sign-in',
    join(folder, 'bin/lab'),
  ]);

  expect(await readFile(account, 'utf8')).toBe(before);
  expect((await away('sign-out')).stderr).toBe('');
});

test('signing in again replaces a damaged account', async () => {
  const account = join(folder, '.config/lab/account.json');

  await mkdir(dirname(account), { recursive: true });
  await writeFile(account, '');

  const damaged = await away('chats');

  const signedIn = await away('sign-in', server);

  expect({
    damaged: damaged.stderr.split('\n')[0],
    signedIn: signedIn.stdout.split('Code: ')[1],
    signedOut: await away('sign-out'),
  }).toEqual({
    damaged: `error: Could not read \`${account}\`. Run \`lab sign-in\` with your Lab’s address to sign in again.`,
    signedIn: `Signed in to ${server} as foo@example.com\n`,
    signedOut: { stderr: '', stdout: `Signed out of ${server}\n` },
  });
});
