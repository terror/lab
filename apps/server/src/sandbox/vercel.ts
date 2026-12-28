import type { NetworkMode } from '@lab/harness';
import { APIError, type NetworkPolicy, Sandbox } from '@vercel/sandbox';
import { Writable } from 'node:stream';

import { report } from '../core/report';
import { type SandboxComputer, type SandboxProvider, quoted } from './provider';

const IDLE_TIMEOUT_MS = 10 * 60_000;

const COMMAND_GRACE_MS = 60_000;

const MIN_EXTENSION_MS = 1_000;

const STOP_MS = 5_000;

export const settling = { ms: 5_000 };

const retention = {
  keepLastSnapshots: { count: 1, expiration: 0 },
  snapshotExpiration: 0,
};

const registries = [
  '*.crates.io',
  '*.github.com',
  '*.githubusercontent.com',
  '*.npmjs.org',
  '*.pythonhosted.org',
  '*.ubuntu.com',
  'bun.sh',
  'crates.io',
  'files.pythonhosted.org',
  'github.com',
  'jsr.io',
  'proxy.golang.org',
  'pypi.org',
  'registry.npmjs.org',
  'registry.yarnpkg.com',
  'sum.golang.org',
];

const policies = {
  full: 'allow-all',
  none: 'deny-all',
  registries: { allow: registries },
} satisfies Record<NetworkMode, NetworkPolicy>;

type VercelCredentials = { projectId: string; teamId: string; token: string };

type Computer = {
  confirmed: NetworkMode | undefined;
  enqueue: <T>(task: () => Promise<T>) => Promise<T>;
  opening: Promise<Sandbox> | undefined;
  startedToRemove: boolean;
  stopping: Timer | undefined;
};

const computers = new Map<string, Computer>();

function computerState(key: string) {
  const known = computers.get(key);

  if (known) {
    return known;
  }

  let pending: Promise<unknown> = Promise.resolve();

  const state: Computer = {
    confirmed: undefined,
    enqueue: (task) => {
      const next = pending.then(task, task);

      pending = next;

      return next;
    },
    opening: undefined,
    startedToRemove: false,
    stopping: undefined,
  };

  computers.set(key, state);

  return state;
}

async function confirmNetwork(
  state: Computer,
  sandbox: Sandbox,
  mode: NetworkMode
) {
  if (state.confirmed === mode) {
    return;
  }

  state.confirmed = undefined;

  await sandbox.update({ networkPolicy: policies[mode] });

  state.confirmed = mode;
}

export async function readUpTo(
  stream: AsyncIterable<Uint8Array | string>,
  limit: number
) {
  const chunks: Uint8Array[] = [];

  let length = 0;

  for await (const chunk of stream) {
    const bytes = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;

    const kept = bytes.subarray(0, limit - length);

    chunks.push(kept);
    length += kept.byteLength;

    if (length >= limit) {
      break;
    }
  }

  const content = new Uint8Array(length);

  let offset = 0;

  for (const chunk of chunks) {
    content.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return content;
}

async function keepRunning(sandbox: Sandbox, needed: number) {
  const left = (sandbox.expiresAt?.getTime() ?? Date.now()) - Date.now();

  if (left >= needed) {
    return;
  }

  try {
    await sandbox.extendTimeout(Math.max(needed - left, MIN_EXTENSION_MS));
  } catch (error) {
    console.error(error);
  }
}

function stopSoon(state: Computer, sandbox: Sandbox) {
  clearTimeout(state.stopping);

  state.stopping = setTimeout(() => {
    state
      .enqueue(async () => {
        if (state.startedToRemove) {
          state.startedToRemove = false;

          await sandbox.stop();
        }
      })
      .catch(report);
  }, settling.ms);
}

export function vercel(auth: VercelCredentials): SandboxProvider {
  const stateOf = ({ name }: Pick<SandboxComputer, 'name'>) =>
    computerState(`${auth.teamId}/${auth.projectId}/${name}`);

  const start = async (computer: SandboxComputer, state: Computer) => {
    state.startedToRemove = false;

    const mode = await computer.networkMode();

    const sandbox = await Sandbox.getOrCreate({
      ...auth,
      ...retention,
      name: computer.name,
      networkPolicy: policies[mode],
      onCreate: async () => {
        state.confirmed = mode;
      },
      resume: true,
      timeout: IDLE_TIMEOUT_MS,
    });

    if (
      sandbox.keepLastSnapshots?.count !== retention.keepLastSnapshots.count
    ) {
      await sandbox.update(retention);
    }

    await confirmNetwork(state, sandbox, await computer.networkMode());

    return sandbox;
  };

  const open = (computer: SandboxComputer) => {
    const state = stateOf(computer);

    state.opening ??= state
      .enqueue(() => start(computer, state))
      .finally(() => {
        state.opening = undefined;
      });

    return state.opening;
  };

  const find = async (computer: string) => {
    try {
      return await Sandbox.get({ ...auth, name: computer });
    } catch (error) {
      if (error instanceof APIError && error.response.status === 404) {
        return undefined;
      }

      throw error;
    }
  };

  return {
    destroy: async (computer) => {
      await (await find(computer))?.delete({ deleteOrphanSnapshots: true });
    },
    inspect: async (computer) => {
      const sandbox = await find(computer);

      return (
        sandbox && {
          createdAt: sandbox.createdAt.toISOString(),
          state: sandbox.status,
        }
      );
    },
    label: 'Vercel Sandbox',
    network: async (computer) => {
      const state = stateOf(computer);

      await state.enqueue(async () => {
        const mode = await computer.networkMode();

        if (state.confirmed === mode) {
          return;
        }

        const sandbox = await find(computer.name);

        if (sandbox) {
          await confirmNetwork(state, sandbox, mode);
        }
      });
    },
    read: async (computer, path, limit) => {
      const stream = await (await open(computer)).readFile({ path });

      return stream ? readUpTo(stream, limit) : undefined;
    },
    run: async (computer, { command, cwd, onOutput, signal, timeoutMs }) => {
      const sandbox = await open(computer);

      await keepRunning(sandbox, timeoutMs + COMMAND_GRACE_MS);

      const sink = new Writable({
        write(chunk: Buffer, _encoding, done) {
          onOutput(chunk.toString('utf8'));
          done();
        },
      });

      signal?.throwIfAborted();

      const connection = new AbortController();

      const group = `/tmp/lab-${crypto.randomUUID()}`;

      const stop = async () => {
        await sandbox
          .runCommand({
            args: [
              '-c',
              `until [ -s ${group} ]; do sleep 0.1; done; kill -KILL -- -$(cat ${group}); rm -f ${group}`,
            ],
            cmd: 'bash',
            signal: AbortSignal.timeout(STOP_MS),
            sudo: true,
            timeoutMs: STOP_MS,
          })
          .catch(report);

        connection.abort(signal?.reason);
      };

      signal?.addEventListener('abort', stop, {
        once: true,
        signal: connection.signal,
      });

      try {
        const finished = await sandbox.runCommand({
          args: [
            '-s',
            'KILL',
            String(timeoutMs / 1_000),
            'bash',
            '-lc',
            `echo $PPID > ${group}; trap 'rm -f ${group}' EXIT; mkdir -p ${quoted(cwd)} && cd ${quoted(cwd)} || exit 1\n${command}`,
          ],
          cmd: 'timeout',
          signal: connection.signal,
          stderr: sink,
          stdout: sink,
          timeoutMs: timeoutMs + STOP_MS,
        });

        return { exitCode: finished.exitCode };
      } finally {
        connection.abort();
      }
    },
    remove: async (computer, path) => {
      const state = stateOf({ name: computer });

      await state.enqueue(async () => {
        clearTimeout(state.stopping);

        const sandbox = await find(computer);

        if (!sandbox) {
          return;
        }

        if (sandbox.status !== 'running') {
          state.startedToRemove = true;
        }

        try {
          await sandbox.runCommand('rm', ['-rf', path]);
        } finally {
          if (state.startedToRemove) {
            stopSoon(state, sandbox);
          }
        }
      });
    },
    stop: async (computer) => {
      await (await find(computer))?.stop();
    },
    write: async (computer, path, content) => {
      await (await open(computer)).writeFiles([{ content, path }]);
    },
  };
}
