import { type Computer, type Where, computerFor } from './chat-computer';
import type { RunningCommand } from './provider';

const OUTPUT_LIMIT = 4_000_000;

export async function run(
  computer: Computer,
  command: string,
  {
    onOutput,
    onStart,
    running,
    signal,
    sites,
    timeoutMs = 120_000,
  }: {
    onOutput?: (chunk: string) => void;
    onStart?: (running: RunningCommand) => Promise<unknown>;
    running?: RunningCommand;
    signal?: AbortSignal;
    sites?: readonly string[];
    timeoutMs?: number;
  } = {}
) {
  const chunks: string[] = [];

  let length = 0;

  const { exitCode } = await computer.provider.run(computer, {
    command,
    cwd: computer.chat,
    onOutput: (chunk) => {
      if (length < OUTPUT_LIMIT) {
        chunks.push(chunk.slice(0, OUTPUT_LIMIT - length));
      }

      length += chunk.length;
      onOutput?.(chunk);
    },
    onStart,
    running,
    signal,
    sites,
    timeoutMs,
  });

  const output = chunks.join('');

  return {
    exitCode,
    output:
      length > OUTPUT_LIMIT
        ? `${output}\n\n[Output cut at ${OUTPUT_LIMIT} characters.]`
        : output,
  };
}

export async function runCommand(
  where: Where,
  {
    command,
    onOutput,
    onStart,
    running,
    signal,
    sites,
    timeoutMs,
  }: {
    command: string;
    onOutput: (chunk: string) => void;
    onStart: (running: RunningCommand) => Promise<unknown>;
    running: RunningCommand | undefined;
    signal: AbortSignal | undefined;
    sites: readonly string[];
    timeoutMs: number;
  }
) {
  const { change } = where;

  let started = Date.now();

  const computer = await computerFor({
    ...where,
    change: {
      ...change,
      onAsking: (asking) => {
        started = Date.now();

        change?.onAsking?.(asking);
      },
    },
  });

  started = Date.now();

  const { exitCode, output } = await run(computer, command, {
    onOutput,
    onStart,
    running,
    signal,
    sites,
    timeoutMs,
  });

  return {
    durationMs: Date.now() - (running?.startedAt ?? started),
    exitCode,
    output,
  };
}
