import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { fauxAssistantMessage, fauxToolCall } from '@earendil-works/pi-ai';
import type { NetworkMode } from '@lab/harness';
import { APIError, type NetworkPolicy, Sandbox } from '@vercel/sandbox';
import { expect, mock, onTestFinished, spyOn, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { mkdtemp, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { signIn } from '../../test/auth';
import { call, chat, settle, toolOutputs } from '../../test/client';
import { script, toolCall } from '../../test/models';
import { credentials } from '../core/credentials';
import { harness } from '../core/harness';
import { startPipelines } from '../pipelines';
import { openLabHarness } from '../runtime';
import { downloads, readUpTo, settling, vercel } from './vercel';

test('reading a file stops at the limit', async () => {
  const state = { closed: false };

  async function* endless() {
    try {
      while (true) {
        yield new Uint8Array([1, 2, 3]);
      }
    } finally {
      state.closed = true;
    }
  }

  expect({ content: await readUpTo(endless(), 5), state }).toEqual({
    content: new Uint8Array([1, 2, 3, 1, 2]),
    state: { closed: true },
  });
});

const provider = vercel({ projectId: 'foo', teamId: 'bar', token: 'baz' });

function fakeSandbox(methods: object, properties: PropertyDescriptorMap = {}) {
  const sandbox: Sandbox = Object.assign(Object.create(Sandbox.prototype), {
    update: async () => undefined,
    ...methods,
  });

  Object.defineProperties(sandbox, {
    expiresAt: { value: new Date(Date.now() + 600_000) },
    keepLastSnapshots: { value: { count: 1 } },
    ...properties,
  });

  spyOn(Sandbox, 'get').mockResolvedValue(sandbox);
  spyOn(Sandbox, 'getOrCreate').mockResolvedValue(sandbox);

  return sandbox;
}

function run(
  name: string,
  command: string,
  options: { signal?: AbortSignal; sites?: string[] } = {}
) {
  return provider.run(
    { name, networkMode: async () => 'ask' },
    {
      command,
      cwd: 'bar',
      onOutput: () => {},
      signal: undefined,
      timeoutMs: 1_000,
      ...options,
    }
  );
}

async function useVercel() {
  await credentials.modify('vercel-sandbox', async () => ({
    env: { projectId: 'foo', teamId: 'bar' },
    key: 'baz',
    type: 'api_key',
  }));

  onTestFinished(() => credentials.delete('vercel-sandbox'));
}

test('a computer is created once, and turning its internet off meanwhile is not lost', async () => {
  const headers = await signIn();

  await call(headers, 'PATCH', '/computer', { network: 'any' });

  await useVercel();

  const [started, finished] = [
    Promise.withResolvers<void>(),
    Promise.withResolvers<void>(),
  ];

  const [created, updated] = [mock(), mock()];

  const state = { exists: false };

  const sandbox = Object.assign(Object.create(Sandbox.prototype), {
    update: updated,
    writeFiles: async () => undefined,
  });

  Object.defineProperty(sandbox, 'keepLastSnapshots', { value: { count: 1 } });

  spyOn(Sandbox, 'get').mockRejectedValue(
    new APIError(new Response(null, { status: 404 }))
  );

  spyOn(Sandbox, 'getOrCreate').mockImplementation(async (params) => {
    if (!state.exists) {
      created(params?.networkPolicy);
      started.resolve();

      await finished.promise;
      await params?.onCreate?.(sandbox);

      state.exists = true;
    }

    return sandbox;
  });

  script(
    fauxAssistantMessage(
      ['bar', 'baz'].map((path) =>
        fauxToolCall('sandbox_write', { content: 'foo', path })
      ),
      { stopReason: 'toolUse' }
    ),
    fauxAssistantMessage('foo')
  );

  const chatting = chat(headers, { content: 'foo' });

  await started.promise;

  const changing = call(headers, 'PATCH', '/computer', { network: 'none' });

  await Bun.sleep(100);

  finished.resolve();

  await Promise.all([changing, chatting]);

  expect({
    created: created.mock.calls,
    updated: updated.mock.calls,
  }).toEqual({
    created: [['allow-all']],
    updated: [[{ networkPolicy: 'deny-all' }]],
  });
});

test('a computer is opened and updated with the internet access saved at that moment', async () => {
  const [created, updated] = [mock(), mock()];

  const sandbox = Object.assign(Object.create(Sandbox.prototype), {
    update: updated,
    writeFiles: async () => undefined,
  });

  Object.defineProperty(sandbox, 'keepLastSnapshots', { value: { count: 1 } });

  const saved: { mode: NetworkMode } = { mode: 'none' };

  const computer = { name: 'qux', networkMode: async () => saved.mode };

  spyOn(Sandbox, 'get').mockResolvedValue(sandbox);

  spyOn(Sandbox, 'getOrCreate').mockImplementation(async (params) => {
    created(params?.networkPolicy);

    await params?.onCreate?.(sandbox);

    return sandbox;
  });

  await provider.write(computer, 'foo', new Uint8Array());

  saved.mode = 'ask';

  const applying = provider.network(computer);

  saved.mode = 'any';

  await applying;

  expect({ created: created.mock.calls, updated: updated.mock.calls }).toEqual({
    created: [['deny-all']],
    updated: [[{ networkPolicy: 'allow-all' }]],
  });
});

test('a computer only downloads, and reaches an approved site while its command runs', async () => {
  const policies: NetworkPolicy[] = [];

  const ran = mock();

  const sandbox = Object.assign(Object.create(Sandbox.prototype), {
    runCommand: async ({ cmd }: { cmd: string }) => {
      ran(cmd, policies.length);

      return { exitCode: 0 };
    },
    update: async ({ networkPolicy }: { networkPolicy: NetworkPolicy }) => {
      policies.push(networkPolicy);
    },
  });

  Object.defineProperties(sandbox, {
    expiresAt: { value: new Date(Date.now() + 600_000) },
    keepLastSnapshots: { value: { count: 1 } },
  });

  spyOn(Sandbox, 'getOrCreate').mockResolvedValue(sandbox);

  await provider.run(
    { name: 'grault', networkMode: async () => 'ask' },
    {
      command: 'foo',
      cwd: 'bar',
      onOutput: () => {},
      signal: undefined,
      sites: ['api.github.com', 'foo.com'],
      timeoutMs: 1_000,
    }
  );

  const rules = [
    {
      match: {
        method: ['POST'],
        path: { regex: '^/[^/]+/[^/]+/git-upload-pack$' },
      },
      transform: [
        {
          headers: { 'content-type': 'application/x-git-upload-pack-request' },
        },
      ],
    },
    {
      match: { method: ['DELETE', 'PATCH', 'POST', 'PUT'] },
      response: {
        body: 'Uploads are off on this computer.',
        contentType: 'text/plain',
        statusCode: 403,
      },
    },
  ];

  const allow = Object.fromEntries(downloads.map((site) => [site, rules]));

  expect({ policies, ran: ran.mock.calls }).toEqual({
    policies: [
      { allow },
      { allow: { ...allow, 'api.github.com': [], 'foo.com': [] } },
      { allow },
    ],
    ran: [
      ['timeout', 2],
      ['ss', 3],
    ],
  });
});

test('connections to an approved site are cut only once no command is running', async () => {
  const calls: string[] = [];

  const [started, finished] = [
    Promise.withResolvers<void>(),
    Promise.withResolvers<void>(),
  ];

  const sandbox = Object.assign(Object.create(Sandbox.prototype), {
    runCommand: async ({ args, cmd }: { args: string[]; cmd: string }) => {
      if (args.at(-1)?.endsWith('\nfoo')) {
        started.resolve();

        await finished.promise;
      }

      calls.push(cmd);

      return { exitCode: 0 };
    },
    update: async () => undefined,
  });

  Object.defineProperties(sandbox, {
    expiresAt: { value: new Date(Date.now() + 600_000) },
    keepLastSnapshots: { value: { count: 1 } },
  });

  spyOn(Sandbox, 'getOrCreate').mockResolvedValue(sandbox);

  const downloading = run('garply', 'foo');

  await started.promise;

  await run('garply', 'bar', { sites: ['foo.com'] });

  finished.resolve();

  await downloading;

  expect(calls).toEqual(['timeout', 'timeout', 'ss']);
});

test('a stopped computer started to delete files stops again once, unless something uses it', async () => {
  const { ms } = settling;

  settling.ms = 50;

  onTestFinished(() => {
    settling.ms = ms;
  });

  const calls: string[] = [];

  const state = { status: 'stopped' };

  const sandbox = Object.assign(Object.create(Sandbox.prototype), {
    runCommand: async (command: string, args: string[]) => {
      state.status = 'running';
      calls.push([command, ...args].join(' '));
    },
    stop: async () => {
      state.status = 'stopped';
      calls.push('stop');
    },
    update: async () => undefined,
    writeFiles: async () => {
      calls.push('write');
    },
  });

  Object.defineProperties(sandbox, {
    keepLastSnapshots: { value: { count: 1 } },
    status: { get: () => state.status },
  });

  spyOn(Sandbox, 'get').mockResolvedValue(sandbox);
  spyOn(Sandbox, 'getOrCreate').mockResolvedValue(sandbox);

  const computer = { name: 'corge', networkMode: async () => 'any' as const };

  await provider.remove('corge', 'foo');
  await provider.remove('corge', 'bar');
  await Bun.sleep(150);
  await provider.remove('corge', 'baz');
  await provider.write(computer, 'foo', new Uint8Array());
  await provider.remove('corge', 'qux');
  await Bun.sleep(150);

  expect(calls).toEqual([
    'rm -rf foo',
    'rm -rf bar',
    'stop',
    'rm -rf baz',
    'write',
    'rm -rf qux',
  ]);
});

test('a computer reset right after its files were deleted is not stopped again', async () => {
  settling.ms = 0;

  const calls: string[] = [];

  fakeSandbox(
    {
      delete: async () => calls.push('delete'),
      runCommand: async () => calls.push('rm'),
      stop: async () => calls.push('stop'),
    },
    { status: { value: 'stopped' } }
  );

  await provider.remove('fred', 'foo');
  await provider.destroy('fred');
  await Bun.sleep(20);

  expect(calls).toEqual(['rm', 'delete']);
});

test('a command that ends because it was stopped counts as stopped', async () => {
  const [started, killed] = [
    Promise.withResolvers<void>(),
    Promise.withResolvers<void>(),
  ];

  fakeSandbox({
    runCommand: async ({ cmd }: { cmd: string }) => {
      if (cmd === 'timeout') {
        started.resolve();

        await killed.promise;

        return { exitCode: 137 };
      }

      killed.resolve();

      return new Promise(() => {});
    },
  });

  const stopping = new AbortController();

  const running = run('waldo', 'foo', { signal: stopping.signal });

  await started.promise;

  stopping.abort(new Error('bar'));

  expect(await running.catch(String)).toBe('Error: bar');
});

test.skipIf(!Bun.which('timeout'))(
  'stopping a chat kills everything its command started',
  async () => {
    const headers = await signIn();

    await useVercel();

    const dir = await mkdtemp(join(tmpdir(), 'lab-'));

    const commands: unknown[] = [];

    const sandbox = Object.assign(Object.create(Sandbox.prototype), {
      runCommand: async ({
        args,
        cmd,
        signal,
        sudo = false,
        timeoutMs,
      }: {
        args: string[];
        cmd: string;
        signal: AbortSignal;
        sudo?: boolean;
        timeoutMs: number;
      }) => {
        commands.push({
          line: [cmd, ...args]
            .join(' ')
            .replaceAll(/lab-[0-9a-f-]{36}/g, 'lab-ID'),
          sudo,
          timeoutMs,
        });

        const child = Bun.spawn([cmd, ...args], { cwd: dir });

        const stopped = Promise.withResolvers<never>();

        signal.addEventListener('abort', () => stopped.reject(signal.reason));

        return {
          exitCode: await Promise.race([child.exited, stopped.promise]),
        };
      },
      update: async () => undefined,
    });

    Object.defineProperties(sandbox, {
      expiresAt: { value: new Date(Date.now() + 600_000) },
      keepLastSnapshots: { value: { count: 1 } },
    });

    spyOn(Sandbox, 'get').mockResolvedValue(sandbox);
    spyOn(Sandbox, 'getOrCreate').mockResolvedValue(sandbox);

    const command = 'true &\ntouch foo && (sleep 1; touch bar) | cat';

    script(toolCall('sandbox_exec', { command }));

    const { body } = await call(headers, 'POST', '/conversations', {
      content: 'baz',
    });

    const cwd = `chats/${body.id}`;

    while (!existsSync(join(dir, cwd, 'foo'))) {
      await Bun.sleep(20);
    }

    await call(headers, 'POST', `/conversations/${body.id}/abort`);
    await settle(body.id);
    await Bun.sleep(1_200);

    expect({ commands, files: await readdir(join(dir, cwd)) }).toEqual({
      commands: [
        {
          line: `timeout -s KILL 120 bash -lc echo $PPID > /tmp/lab-ID; trap 'rm -f /tmp/lab-ID' EXIT; mkdir -p '${cwd}' && cd '${cwd}' || exit 1\n${command}`,
          sudo: false,
          timeoutMs: 125_000,
        },
        {
          line: 'bash -c until [ -s /tmp/lab-ID ]; do sleep 0.1; done; kill -KILL -- -$(cat /tmp/lab-ID); rm -f /tmp/lab-ID',
          sudo: true,
          timeoutMs: 5_000,
        },
      ],
      files: ['foo'],
    });
  }
);

test('a command carries on while Lab restarts', async () => {
  const headers = await signIn();

  await useVercel();

  const started = Promise.withResolvers<void>();

  const commands: string[] = [];

  const sandbox = Object.assign(Object.create(Sandbox.prototype), {
    getCommand: async (id: string) => ({
      logs: async function* () {
        yield { data: `${id} bar`, stream: 'stdout' };
      },
      wait: async () => ({ exitCode: 0 }),
    }),
    runCommand: async ({
      cmd,
      onStart,
      signal,
    }: {
      cmd: string;
      onStart?: (command: { cmdId: string }) => Promise<void>;
      signal: AbortSignal;
    }) => {
      commands.push(cmd);

      await onStart?.({ cmdId: 'foo' });

      started.resolve();

      const stopped = Promise.withResolvers<never>();

      signal.addEventListener('abort', () => stopped.reject(signal.reason));

      return stopped.promise;
    },
    update: async () => undefined,
  });

  Object.defineProperties(sandbox, {
    expiresAt: { value: new Date(Date.now() + 600_000) },
    keepLastSnapshots: { value: { count: 1 } },
  });

  spyOn(Sandbox, 'get').mockResolvedValue(sandbox);
  spyOn(Sandbox, 'getOrCreate').mockResolvedValue(sandbox);

  script(
    toolCall('sandbox_exec', { command: 'baz' }),
    fauxAssistantMessage('qux')
  );

  const { body } = await call(headers, 'POST', '/conversations', {
    content: 'foo',
  });

  await started.promise;

  await harness().close(BACKGROUND_CONTEXT);
  await openLabHarness();

  startPipelines();
  harness().resume();

  await settle(body.id);

  expect({
    commands,
    outputs: await toolOutputs(headers, body.id),
  }).toEqual({
    commands: ['timeout'],
    outputs: ['Exit code 0\n\nfoo bar'],
  });
});

test('a computer outlives a long command, keeps one saved copy, and leaves none when reset', async () => {
  const headers = await signIn();

  await useVercel();

  const [extended, updated, deleted] = [mock(), mock(), mock()];

  const sandbox = Object.assign(Object.create(Sandbox.prototype), {
    delete: deleted,
    extendTimeout: extended,
    runCommand: async () => ({ exitCode: 0 }),
    update: updated,
  });

  Object.defineProperties(sandbox, {
    expiresAt: { get: () => new Date(Date.now() + 300_000) },
    keepLastSnapshots: { value: undefined },
  });

  spyOn(Sandbox, 'get').mockResolvedValue(sandbox);
  spyOn(Sandbox, 'getOrCreate').mockResolvedValue(sandbox);

  script(
    toolCall('sandbox_exec', { command: 'foo' }),
    toolCall('sandbox_exec', { command: 'foo', timeout: 1_800 }),
    fauxAssistantMessage('bar')
  );

  await chat(headers, { content: 'baz' });
  await call(headers, 'DELETE', '/computer');

  const retention = {
    keepLastSnapshots: { count: 1, expiration: 0 },
    snapshotExpiration: 0,
  };

  expect({
    deleted: deleted.mock.calls,
    extended: extended.mock.calls.map(([ms]) => Math.round(ms / 60_000)),
    updated: updated.mock.calls.filter(
      ([change]) => change.snapshotExpiration === 0
    ),
  }).toEqual({
    deleted: [[{ deleteOrphanSnapshots: true }]],
    extended: [26],
    updated: [[retention], [retention]],
  });
});
