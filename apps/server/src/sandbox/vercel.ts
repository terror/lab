import { type NetworkMode, templates } from '@lab/harness';
import { assertNever } from '@lab/protocol/assert';
import {
  APIError,
  type NetworkPolicy,
  type NetworkPolicyRule,
  Sandbox,
} from '@vercel/sandbox';
import { Writable } from 'node:stream';

import { harnessClosed } from '../core/harness';
import { report } from '../core/report';
import {
  type RunningCommand,
  type SandboxComputer,
  type SandboxProvider,
  quoted,
} from './provider';

const IDLE_TIMEOUT_MS = 10 * 60_000;

const COMMAND_GRACE_MS = 60_000;

const MIN_EXTENSION_MS = 1_000;

const STOP_MS = 5_000;

export const settling = { ms: 5_000 };

const retention = {
  keepLastSnapshots: { count: 1, expiration: 0 },
  snapshotExpiration: 0,
};

export const downloads = [
  'api.github.com',
  'archive.ubuntu.com',
  'bun.sh',
  'cdn.amazonlinux.com',
  'codeload.github.com',
  'crates.io',
  'files.pythonhosted.org',
  'github.com',
  'index.crates.io',
  'jsr.io',
  'npm.jsr.io',
  'objects.githubusercontent.com',
  'ports.ubuntu.com',
  'pypi.org',
  'raw.githubusercontent.com',
  'registry.npmjs.org',
  'registry.yarnpkg.com',
  'release-assets.githubusercontent.com',
  'security.ubuntu.com',
  'static.crates.io',
];

const cloning: NetworkPolicyRule = {
  match: {
    method: ['POST'],
    path: { regex: '^/[^/]+/[^/]+/git-upload-pack$' },
  },
  transform: [
    { headers: { 'content-type': 'application/x-git-upload-pack-request' } },
  ],
};

const noUploads: NetworkPolicyRule = {
  match: { method: ['DELETE', 'PATCH', 'POST', 'PUT'] },
  response: {
    body: 'Uploads are off on this computer.',
    contentType: 'text/plain',
    statusCode: 403,
  },
};

function rulesFor(
  sites: readonly string[],
  rules: NetworkPolicyRule[]
): Record<string, NetworkPolicyRule[]> {
  return Object.fromEntries(sites.map((site) => [site, rules]));
}

function policyFor(
  mode: NetworkMode,
  approved: Iterable<readonly string[]>
): NetworkPolicy {
  switch (mode) {
    case 'any':
      return 'allow-all';
    case 'ask':
      return {
        allow: {
          ...rulesFor(downloads, [cloning, noUploads]),
          ...rulesFor([...approved].flat(), []),
        },
      };
    case 'none':
      return 'deny-all';
    default:
      return assertNever(mode);
  }
}

type VercelCredentials = { projectId: string; teamId: string; token: string };

type Computer = {
  approved: Set<readonly string[]>;
  confirmed: string | undefined;
  enqueue: <T>(task: () => Promise<T>) => Promise<T>;
  lingering: boolean;
  opening: Promise<Sandbox> | undefined;
  running: number;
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
    approved: new Set(),
    confirmed: undefined,
    enqueue: (task) => {
      const next = pending.then(task, task);

      pending = next;

      return next;
    },
    lingering: false,
    opening: undefined,
    running: 0,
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
  const networkPolicy = policyFor(mode, state.approved);

  const wanted = JSON.stringify(networkPolicy);

  if (state.confirmed === wanted) {
    return;
  }

  state.confirmed = undefined;

  await sandbox.update({ networkPolicy });

  state.confirmed = wanted;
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

async function hangUp(state: Computer, sandbox: Sandbox) {
  if (!state.lingering || state.running > 0) {
    return;
  }

  state.lingering = false;

  await sandbox.runCommand({
    args: ['-K', 'dport', '=', ':443'],
    cmd: 'ss',
    signal: AbortSignal.timeout(STOP_MS),
    sudo: true,
    timeoutMs: STOP_MS,
  });
}

async function follow(
  sandbox: Sandbox,
  { id }: RunningCommand,
  onOutput: (chunk: string) => void,
  signal: AbortSignal
) {
  try {
    const command = await sandbox.getCommand(id, { signal });

    for await (const { data } of command.logs({ signal })) {
      onOutput(data);
    }

    return await command.wait({ signal });
  } catch (error) {
    signal.throwIfAborted();
    report(error);

    throw new Error(templates.restarted, { cause: error });
  }
}

function cancelStop(state: Computer) {
  clearTimeout(state.stopping);
  state.stopping = undefined;
}

function stopSoon(state: Computer, sandbox: Sandbox) {
  cancelStop(state);

  const timer = setTimeout(() => {
    state
      .enqueue(async () => {
        if (state.stopping === timer) {
          state.stopping = undefined;

          await sandbox.stop();
        }
      })
      .catch(report);
  }, settling.ms);

  state.stopping = timer;
}

export function vercel(auth: VercelCredentials): SandboxProvider {
  const stateOf = ({ name }: Pick<SandboxComputer, 'name'>) =>
    computerState(`${auth.teamId}/${auth.projectId}/${name}`);

  const start = async (computer: SandboxComputer, state: Computer) => {
    cancelStop(state);

    const networkPolicy = policyFor(
      await computer.networkMode(),
      state.approved
    );

    const sandbox = await Sandbox.getOrCreate({
      ...auth,
      ...retention,
      name: computer.name,
      networkPolicy,
      onCreate: async () => {
        state.confirmed = JSON.stringify(networkPolicy);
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

        if (
          state.confirmed === JSON.stringify(policyFor(mode, state.approved))
        ) {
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
    run: async (
      computer,
      {
        command,
        cwd,
        onOutput,
        onStart,
        running,
        signal,
        sites = [],
        timeoutMs,
      }
    ) => {
      const sandbox = await open(computer);

      const state = stateOf(computer);

      const applyNetwork = () =>
        state.enqueue(async () =>
          confirmNetwork(state, sandbox, await computer.networkMode())
        );

      await keepRunning(sandbox, timeoutMs + COMMAND_GRACE_MS);

      const sink = new Writable({
        write(chunk: Buffer, _encoding, done) {
          onOutput(chunk.toString('utf8'));
          done();
        },
      });

      signal?.throwIfAborted();

      const connection = new AbortController();

      const group = running?.group ?? `/tmp/lab-${crypto.randomUUID()}`;

      const stop = async () => {
        if (await harnessClosed()) {
          connection.abort(signal?.reason);

          return;
        }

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

      signal?.addEventListener('abort', () => void stop(), {
        once: true,
        signal: connection.signal,
      });

      await state.enqueue(async () => {
        state.running += 1;
      });

      try {
        if (sites.length > 0) {
          state.approved.add(sites);

          await applyNetwork();
        }

        if (running) {
          const { exitCode } = await follow(
            sandbox,
            running,
            onOutput,
            connection.signal
          );

          signal?.throwIfAborted();

          return { exitCode };
        }

        const startedAt = Date.now();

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
          onStart: async ({ cmdId: id }) => {
            await onStart?.({ group, id, startedAt }).catch(report);
          },
          signal: connection.signal,
          stderr: sink,
          stdout: sink,
          timeoutMs: timeoutMs + STOP_MS,
        });

        signal?.throwIfAborted();

        return { exitCode: finished.exitCode };
      } finally {
        connection.abort();

        state.running -= 1;

        const left = signal?.aborted === true && (await harnessClosed());

        if (state.approved.delete(sites) && !left) {
          state.lingering = true;

          await applyNetwork().catch(report);
        }

        if (state.lingering && !left) {
          await state.enqueue(() => hangUp(state, sandbox)).catch(report);
        }
      }
    },
    remove: async (computer, path) => {
      const state = stateOf({ name: computer });

      await state.enqueue(async () => {
        const sandbox = await find(computer);

        if (!sandbox) {
          return;
        }

        const idle =
          state.stopping !== undefined || sandbox.status !== 'running';

        try {
          await sandbox.runCommand('rm', ['-rf', path]);
        } finally {
          if (idle) {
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
