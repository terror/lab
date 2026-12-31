import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { Home } from './homes';
import { socketFilter } from './sockets';

const PROCESSES = 512;

const SCRIPT_MS = 60_000;

const PATH = '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin';

function environment({ path }: Home) {
  const local = `${path}/.local`;

  return {
    GIT_PAGER: 'cat',
    HOME: path,
    LANG: 'C.UTF-8',
    MPLBACKEND: 'Agg',
    NODE_PATH: `${local}/lib/node_modules`,
    NPM_CONFIG_FUND: 'false',
    NPM_CONFIG_PREFIX: local,
    NPM_CONFIG_PROGRESS: 'false',
    NPM_CONFIG_UPDATE_NOTIFIER: 'false',
    PAGER: 'cat',
    PATH: `${local}/bin:${PATH}`,
    PIP_BREAK_SYSTEM_PACKAGES: '1',
    PIP_DISABLE_PIP_VERSION_CHECK: '1',
    PIP_PROGRESS_BAR: 'off',
    TERM: 'dumb',
    TMPDIR: `${path}/.tmp`,
  };
}

export function stop(pid: number | undefined) {
  if (pid === undefined) {
    return;
  }

  try {
    process.kill(-pid, 'SIGKILL');
  } catch {
    return;
  }
}

function writeFilter() {
  if (process.arch !== 'arm64' && process.arch !== 'x64') {
    throw new Error(`Lab’s computer doesn’t run on ${process.arch}`);
  }

  const path = join(mkdtempSync(join(tmpdir(), 'lab-')), 'sockets');

  writeFileSync(path, socketFilter(process.arch));

  return path;
}

export function openProcesses(separate: boolean) {
  const filter = separate ? writeFilter() : undefined;

  const start = (
    home: Home,
    command: string[],
    env: Record<string, string> = {}
  ) => {
    const identity = filter
      ? [
          'choom',
          '--adjust=500',
          '--',
          'prlimit',
          '--core=0',
          `--nproc=${PROCESSES}`,
          'setpriv',
          `--reuid=${home.id}`,
          `--regid=${home.id}`,
          '--clear-groups',
          '--no-new-privs',
          `--seccomp-filter=${filter}`,
        ]
      : [];

    const [file = '', ...args] = [...identity, ...command];

    return spawn(file, args, {
      cwd: home.path,
      detached: true,
      env: { ...environment(home), ...env },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
  };

  return {
    clean: ({ id }: Home) => {
      if (separate) {
        Bun.spawnSync([
          'find',
          '/tmp',
          '/var/tmp',
          '/dev/shm',
          '-user',
          String(id),
          '-delete',
        ]);
      }
    },
    end: ({ id }: Home) => {
      if (separate) {
        Bun.spawnSync(['pkill', '-KILL', '-U', String(id)]);
      }
    },
    running: ({ id }: Home) =>
      separate && Bun.spawnSync(['pgrep', '-U', String(id)]).exitCode === 0,
    script: async (
      home: Home,
      script: string,
      args: string[],
      input?: Uint8Array
    ) => {
      const child = start(home, ['bash', '-c', script, 'bash', ...args]);

      const output: Buffer[] = [];

      const errors: Buffer[] = [];

      child.stdout.on('data', (chunk: Buffer) => output.push(chunk));
      child.stderr.on('data', (chunk: Buffer) => errors.push(chunk));

      child.stdin.on('error', () => undefined);
      child.stdin.end(input);

      const { promise, reject, resolve } = Promise.withResolvers<number>();

      const timer = setTimeout(() => stop(child.pid), SCRIPT_MS);

      child.on('error', reject);
      child.on('close', (code) => {
        clearTimeout(timer);
        resolve(code ?? 1);
      });

      return {
        error: () => Buffer.concat(errors).toString('utf8').trim(),
        exitCode: await promise,
        output: Buffer.concat(output),
      };
    },
    separate,
    start,
  };
}

export type Processes = ReturnType<typeof openProcesses>;
