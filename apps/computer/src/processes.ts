import { spawn } from 'node:child_process';

import type { Home } from './homes';

const PATH = '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin';

function environment({ path }: Home) {
  const local = `${path}/.local`;

  return {
    HOME: path,
    LANG: 'C.UTF-8',
    NPM_CONFIG_PREFIX: local,
    PATH: `${local}/bin:${PATH}`,
    PIP_BREAK_SYSTEM_PACKAGES: '1',
    PIP_USER: '1',
    TERM: 'dumb',
  };
}

export function openProcesses(separate: boolean) {
  const start = (
    home: Home,
    command: string[],
    env: Record<string, string> = {}
  ) => {
    const identity = separate
      ? [
          'setpriv',
          `--reuid=${home.id}`,
          `--regid=${home.id}`,
          '--clear-groups',
          '--no-new-privs',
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

      child.on('error', reject);
      child.on('close', (code) => resolve(code ?? 1));

      return {
        error: () => Buffer.concat(errors).toString('utf8').trim(),
        exitCode: await promise,
        output: Buffer.concat(output),
      };
    },
    start,
  };
}

export type Processes = ReturnType<typeof openProcesses>;
