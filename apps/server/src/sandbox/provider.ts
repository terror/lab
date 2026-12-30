import type { NetworkMode } from '@lab/harness';

type ComputerState = {
  createdAt: string;
  state:
    | 'aborted'
    | 'failed'
    | 'pending'
    | 'running'
    | 'snapshotting'
    | 'stopped'
    | 'stopping';
};

export type SandboxComputer = {
  name: string;
  networkMode: () => Promise<NetworkMode>;
};

export type RunningCommand = { group: string; id: string; startedAt: number };

export type SandboxProvider = {
  destroy(computer: string): Promise<void>;
  inspect(computer: string): Promise<ComputerState | undefined>;
  label: string;
  local?: boolean;
  network(computer: SandboxComputer): Promise<void>;
  read(
    computer: SandboxComputer,
    path: string,
    limit: number
  ): Promise<Uint8Array | undefined>;
  run(
    computer: SandboxComputer,
    options: {
      command: string;
      cwd: string;
      onOutput: (chunk: string) => void;
      onStart?: (running: RunningCommand) => Promise<unknown>;
      running?: RunningCommand;
      signal: AbortSignal | undefined;
      sites?: readonly string[];
      timeoutMs: number;
    }
  ): Promise<{ exitCode: number }>;
  remove(computer: string, path: string): Promise<void>;
  stop(computer: string): Promise<void>;
  write(
    computer: SandboxComputer,
    path: string,
    content: Uint8Array
  ): Promise<void>;
};

export function quoted(value: string) {
  return `'${value.replaceAll("'", "'\\''")}'`;
}
