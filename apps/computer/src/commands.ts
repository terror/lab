import { randomUUID } from 'node:crypto';

import type { Home } from './homes';
import type { Processes } from './processes';

const KILLED = 137;

const OUTPUT_LIMIT = 5_000_000;

const DRAIN_MS = 250;

const BEAT_MS = 30_000;

const KEPT_MS = 60 * 60_000;

type Command = {
  changed: PromiseWithResolvers<void>;
  exitCode: number | undefined;
  home: Home;
  length: number;
  output: string[];
  pid: number | undefined;
};

export type CommandEvent = { exitCode?: number; output?: string };

function kill(pid: number | undefined) {
  if (pid === undefined) {
    return;
  }

  try {
    process.kill(-pid, 'SIGKILL');
  } catch {
    return;
  }
}

function change(command: Command) {
  const { changed } = command;

  command.changed = Promise.withResolvers();

  changed.resolve();
}

async function* follow(command: Command): AsyncGenerator<CommandEvent> {
  let next = 0;

  while (true) {
    const { changed } = command;

    const output = command.output.slice(next).join('');

    next = command.output.length;

    if (output) {
      yield { output };
    }

    if (next < command.output.length) {
      continue;
    }

    if (command.exitCode !== undefined) {
      yield { exitCode: command.exitCode };

      return;
    }

    let timer: Timer | undefined;

    const beat = new Promise<'beat'>((resolve) => {
      timer = setTimeout(() => resolve('beat'), BEAT_MS);
    });

    const woken = await Promise.race([changed.promise, beat]);

    clearTimeout(timer);

    if (woken === 'beat') {
      yield {};
    }
  }
}

export function openCommands(processes: Processes) {
  const commands = new Map<string, Command>();

  const find = (home: Home, id: string) => {
    const command = commands.get(id);

    return command?.home.path === home.path ? command : undefined;
  };

  return {
    end: (home: Home) => {
      for (const { home: owner, pid } of commands.values()) {
        if (owner.path === home.path) {
          kill(pid);
        }
      }
    },
    follow: (home: Home, id: string) => {
      const command = find(home, id);

      return command && follow(command);
    },
    kill: (home: Home, id: string) => {
      const command = find(home, id);

      if (command && command.exitCode === undefined) {
        kill(command.pid);
      }
    },
    start: (
      home: Home,
      {
        command: script,
        cwd,
        env,
        timeoutMs,
      }: {
        command: string;
        cwd: string;
        env: Record<string, string>;
        timeoutMs: number;
      }
    ) => {
      const id = randomUUID();

      const child = processes.start(
        home,
        [
          'bash',
          '-c',
          'umask 077; exec 2>&1 < /dev/null; mkdir -p -- "$1" && cd -- "$1" || exit 1; eval "$2"',
          'bash',
          cwd,
          script,
        ],
        env
      );

      const command: Command = {
        changed: Promise.withResolvers(),
        exitCode: undefined,
        home,
        length: 0,
        output: [],
        pid: child.pid,
      };

      commands.set(id, command);

      const add = (text: string) => {
        if (command.exitCode === undefined && command.length < OUTPUT_LIMIT) {
          command.output.push(text.slice(0, OUTPUT_LIMIT - command.length));
          command.length += text.length;
          change(command);
        }
      };

      const timer = setTimeout(() => kill(child.pid), timeoutMs);

      const finish = (exitCode: number) => {
        if (command.exitCode !== undefined) {
          return;
        }

        clearTimeout(timer);
        command.exitCode = exitCode;
        change(command);

        setTimeout(() => commands.delete(id), KEPT_MS).unref();
      };

      child.stdin.on('error', () => undefined);
      child.stdin.end();

      child.stdout.setEncoding('utf8').on('data', add);

      child.on('error', (error) => {
        add(error.message);
        finish(1);
      });

      child.on('exit', (code) => {
        const exitCode = code ?? KILLED;

        clearTimeout(timer);
        child.on('close', () => finish(exitCode));
        setTimeout(() => finish(exitCode), DRAIN_MS);
      });

      return id;
    },
  };
}
