import { type NetworkMode, defaultNetwork } from '@lab/harness';
import { APIError, type NetworkPolicy, Sandbox } from '@vercel/sandbox';
import { Writable } from 'node:stream';

import { type SandboxProvider, quoted } from './provider';

const IDLE_TIMEOUT_MS = 10 * 60_000;

const COMMAND_GRACE_MS = 60_000;

const MIN_EXTENSION_MS = 1_000;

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

const desired = new Map<string, NetworkMode>();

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

export function vercel(auth: VercelCredentials): SandboxProvider {
  const open = async (computer: string) => {
    const sandbox = await Sandbox.getOrCreate({
      ...auth,
      ...retention,
      name: computer,
      networkPolicy: policies[desired.get(computer) ?? defaultNetwork],
      resume: true,
      timeout: IDLE_TIMEOUT_MS,
    });

    if (
      sandbox.keepLastSnapshots?.count !== retention.keepLastSnapshots.count
    ) {
      await sandbox.update(retention);
    }

    return sandbox;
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
    network: async (computer, mode) => {
      desired.set(computer, mode);

      await (await find(computer))?.update({ networkPolicy: policies[mode] });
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

      const finished = await sandbox.runCommand({
        args: [
          '-lc',
          `mkdir -p ${quoted(cwd)} && cd ${quoted(cwd)} && ${command}`,
        ],
        cmd: 'bash',
        signal,
        stderr: sink,
        stdout: sink,
        timeoutMs,
      });

      return { exitCode: finished.exitCode };
    },
    remove: async (computer, path) => {
      await (await find(computer))?.runCommand('rm', ['-rf', path]);
    },
    stop: async (computer) => {
      await (await find(computer))?.stop();
    },
    write: async (computer, path, content) => {
      await (await open(computer)).writeFiles([{ content, path }]);
    },
  };
}
