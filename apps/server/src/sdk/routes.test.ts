import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { afterAll, beforeAll, expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';

import { signIn } from '../../test/auth';
import { call } from '../../test/client';
import { script, toolCall } from '../../test/models';
import app from '../app';

const made = { folder: '' };

// Inside the server, where TypeScript finds the types of Node.
beforeAll(async () => {
  made.folder = await mkdtemp(join(import.meta.dir, 'made-'));

  const { body } = await call(await signIn(), 'GET', '/sdk');

  await Bun.write(join(made.folder, 'lab.ts'), body.code);
});

afterAll(async () => rm(made.folder, { recursive: true }));

async function connect(headers: Headers) {
  const server = Bun.serve({
    fetch: (request, serving) => app.fetch(request, serving),
    hostname: '127.0.0.1',
    port: 0,
  });

  onTestFinished(() => server.stop(true));

  const sdk = await import(join(made.folder, 'lab.ts'));

  return sdk.connect({
    cookie: headers.get('cookie') ?? '',
    origin: server.url.origin,
  });
}

function failure(error: Error & { chat?: number; status?: number }) {
  return [error.name, error.message, error.status];
}

test('the SDK is correct TypeScript', async () => {
  await Bun.write(
    join(made.folder, 'script.ts'),
    `import { type ProjectList, LabError, connect } from './lab.ts';

const lab = connect();

export async function main() {
  const { projects }: ProjectList = await lab.projects.list();

  const name: string | undefined = projects[0]?.name;

  await lab.chats.list();
  await lab.chats.list({ limit: 5 });
  await lab.settings.theme({ theme: 'dark' });

  // @ts-expect-error A theme Lab doesn’t have
  await lab.settings.theme({ theme: 'foo' });

  // @ts-expect-error A chat is needed
  await lab.chats.pin({});

  return [name, LabError];
}
`
  );

  const checked = Bun.spawnSync(
    [
      'bunx',
      'tsc',
      '--noEmit',
      '--strict',
      '--erasableSyntaxOnly',
      '--allowImportingTsExtensions',
      '--ignoreConfig',
      '--module',
      'nodenext',
      '--target',
      'esnext',
      '--types',
      'bun',
      join(made.folder, 'script.ts'),
    ],
    { cwd: join(import.meta.dir, '../..') }
  );

  expect(checked.stdout.toString()).toBe('');
}, 30_000);

test('a script uses Lab with the SDK', async () => {
  const lab = await connect(await signIn());

  const { project } = await lab.projects.create({ name: 'foo' });

  await lab.projects.addFile({ name: 'a/b', project: project.id, text: 'bar' });

  const { files } = await lab.projects.files({ project: project.id });

  await lab.projects.delete({ project: project.id });

  const { theme } = (await lab.settings.theme({ theme: 'dark' })).preferences;

  expect({
    files,
    models: (await lab.models.list()).models.length > 0,
    projects: (await lab.projects.list()).projects,
    refused: await lab.projects.delete({ project: project.id }).catch(failure),
    strange: await lab.apps.versions({ app: '..', chat: 1 }).catch(failure),
    theme,
    trash: (await lab.trash.list()).items.length,
  }).toEqual({
    files: [expect.objectContaining({ name: 'a/b' })],
    models: true,
    projects: [],
    refused: ['LabError', 'Project not found', 404],
    strange: ['LabError', '“..” isn’t the name of anything in Lab', undefined],
    theme: 'dark',
    trash: 1,
  });
});

test('a script asks Lab something and carries on', async () => {
  const lab = await connect(await signIn());

  script(fauxAssistantMessage('foo “bar”\n\nbaz'));

  const pieces: string[] = [];

  const first = await lab.ask('one', {
    model: 'vercel-ai-gateway/anthropic/claude-haiku-5.5',
    onText: (text: string) => pieces.push(text),
  });

  script(fauxAssistantMessage('qux'));

  const second = await lab.ask('two', { chat: first.chat });

  script(toolCall('ask_user', { options: ['a', 'b'], question: 'which' }));

  const asking = await lab.ask('three', { chat: first.chat }).catch(failure);

  const busy = await lab.ask('four', { chat: first.chat }).catch(failure);

  const { asks } = await lab.chats.question({ chat: first.chat });

  await lab.chats.stop({ chat: first.chat });

  const { messages } = await lab.chats.read({ chat: first.chat });

  expect({
    asking,
    asks: asks.length,
    busy,
    messages: messages.slice(0, 4),
    pieces: pieces.join(''),
    texts: [first.text, second.text],
  }).toEqual({
    asking: [
      'LabError',
      'Lab has a question first. See it with lab.chats.question()',
      undefined,
    ],
    asks: 1,
    busy: ['LabError', 'Lab is still answering in this chat', undefined],
    messages: [
      { from: 'You', text: 'one' },
      { from: 'Lab', text: 'foo “bar”\n\nbaz' },
      { from: 'You', text: 'two' },
      { from: 'Lab', text: 'qux' },
    ],
    pieces: 'foo “bar”\n\nbaz',
    texts: ['foo “bar”\n\nbaz', 'qux'],
  });
});

test('a script keeps its sign-in to itself', async () => {
  const { connect: open } = await import(join(made.folder, 'lab.ts'));

  const told = (cookie: string, origin: string) => {
    try {
      open({ cookie, origin });
    } catch (error) {
      return failure(error as Error)[1];
    }

    return undefined;
  };

  const insecure = 'The address of Lab has to start with https://';

  const wrong = 'That isn’t a cookie of Lab';

  expect([
    told('foo=bar', 'http://localhost:3000'),
    told('foo=bar', 'https://foo.test'),
    told('foo=bar', 'http://foo.test'),
    told('foo=bar', 'http://localhost.foo.test'),
    told('foo=bar\n', 'https://foo.test'),
    told('', 'https://foo.test'),
  ]).toEqual([undefined, undefined, insecure, insecure, wrong, wrong]);
});

test('a script is told when the connection is lost', async () => {
  const lost = Bun.serve({
    fetch: ({ url }) =>
      url.endsWith('/conversations')
        ? Response.json({ id: 7 })
        : new Response(
            new ReadableStream({
              pull(controller) {
                controller.error(new Error('foo'));
              },
            })
          ),
    hostname: '127.0.0.1',
    port: 0,
  });

  onTestFinished(() => lost.stop(true));

  const { connect: open } = await import(join(made.folder, 'lab.ts'));

  const lab = open({ cookie: 'foo=bar', origin: lost.url.origin });

  const error = await lab.ask('foo').catch((reason: unknown) => reason);

  expect([error.chat, error.message]).toEqual([
    7,
    'Lost the connection while Lab was answering',
  ]);
});

test('a script is told when it has to sign in', async () => {
  const lab = await connect(new Headers({ cookie: 'foo=bar' }));

  expect(await lab.projects.list().catch(failure)).toEqual([
    'LabError',
    'Your sign-in has ended. Run `lab sign-in` again',
    401,
  ]);
});
