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

export type SandboxProvider = {
  destroy(computer: string): Promise<void>;
  inspect(computer: string): Promise<ComputerState | undefined>;
  label: string;
  network(computer: string, mode: NetworkMode): Promise<void>;
  read(
    computer: string,
    path: string,
    limit: number
  ): Promise<Uint8Array | undefined>;
  run(
    computer: string,
    options: {
      command: string;
      cwd: string;
      onOutput: (chunk: string) => void;
      signal: AbortSignal | undefined;
      timeoutMs: number;
    }
  ): Promise<{ exitCode: number }>;
  remove(computer: string, path: string): Promise<void>;
  stop(computer: string): Promise<void>;
  write(computer: string, path: string, content: Uint8Array): Promise<void>;
};

export function quoted(value: string) {
  return `'${value.replaceAll("'", "'\\''")}'`;
}
