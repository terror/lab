import { fauxAssistantMessage, fauxToolCall } from '@earendil-works/pi-ai';
import type { NetworkMode } from '@lab/harness';
import { APIError, Sandbox } from '@vercel/sandbox';
import { expect, mock, onTestFinished, spyOn, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { mkdtemp, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { signIn } from '../../test/auth';
import { call, chat, create, settle } from '../../test/client';
import { script, toolCall } from '../../test/models';
import { credentials } from '../models/credentials';
import { readUpTo, vercel } from './vercel';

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

  const provider = vercel({ projectId: 'foo', teamId: 'bar', token: 'baz' });

  const computer = {
    name: 'qux',
    networkMode: async () => saved.mode,
    onResume: async () => undefined,
  };

  spyOn(Sandbox, 'get').mockResolvedValue(sandbox);

  spyOn(Sandbox, 'getOrCreate').mockImplementation(async (params) => {
    created(params?.networkPolicy);

    await params?.onCreate?.(sandbox);

    return sandbox;
  });

  await provider.write(computer, 'foo', new Uint8Array());

  saved.mode = 'registries';

  const applying = provider.network(computer);

  saved.mode = 'full';

  await applying;

  expect({ created: created.mock.calls, updated: updated.mock.calls }).toEqual({
    created: [['deny-all']],
    updated: [[{ networkPolicy: 'allow-all' }]],
  });
});

test('files of a deleted chat go right away on a running computer, or when a stopped one starts', async () => {
  const headers = await signIn();

  await useVercel();

  const [first, second, kept] = [
    await create(headers),
    await create(headers),
    await create(headers),
  ];

  const commands: unknown[] = [];

  const state = { status: 'running' };

  const sandbox = Object.assign(Object.create(Sandbox.prototype), {
    runCommand: async (command: string, args: string[]) => {
      commands.push([command, ...args]);

      return { stdout: async () => `${second}\n${kept}\nfoo\n` };
    },
    update: async () => undefined,
    writeFiles: async () => {
      commands.push('write');
    },
  });

  Object.defineProperties(sandbox, {
    keepLastSnapshots: { value: { count: 1 } },
    status: { get: () => state.status },
  });

  spyOn(Sandbox, 'get').mockResolvedValue(sandbox);

  spyOn(Sandbox, 'getOrCreate').mockImplementation(async (params) => {
    await params?.onResume?.(sandbox);

    return sandbox;
  });

  const purge = async (id: number) => {
    await call(headers, 'DELETE', `/conversations/${id}`);
    await call(headers, 'DELETE', `/trash/conversation/${id}`);
  };

  await purge(first);

  state.status = 'stopped';

  await purge(second);
  await call(headers, 'DELETE', `/conversations/${kept}`);

  script(
    toolCall('sandbox_write', { content: 'foo', path: 'bar' }),
    fauxAssistantMessage('baz')
  );

  await chat(headers, { content: 'foo' });

  expect(commands).toEqual([
    ['rm', '-rf', `chats/${first}`],
    ['ls', 'chats'],
    ['rm', '-rf', `chats/${second}`],
    'write',
  ]);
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
