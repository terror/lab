import type { Clock } from '@/lib/chat/presence';
import type { LiveState } from '@earendil-works/pi-durable';
import { assertNever } from '@lab/protocol/assert';

type Retry = NonNullable<NonNullable<LiveState['generation']>['retry']>;

export type Backoff = { at: number; error: string };

export type LiveRun = {
  clock: Clock;
  step:
    | { activity?: string; kind: 'thinking' }
    | { backoff: Backoff; kind: 'retrying' }
    | { kind: 'busy' };
};

export type RunPhase =
  | { kind: 'answering' }
  | { kind: 'finishing' }
  | { kind: 'idle' }
  | { kind: 'retrying'; retry: Retry }
  | { kind: 'thinking' }
  | { kind: 'tools' };

export function runPhase(
  live: LiveState | undefined,
  answering: boolean
): RunPhase {
  if (live?.run === undefined) {
    return { kind: 'idle' };
  }

  const retry = live.generation?.retry;

  if (retry) {
    return { kind: 'retrying', retry };
  }

  if (answering) {
    return { kind: 'answering' };
  }

  if ((live.tools ?? []).some(({ status }) => status !== 'done')) {
    return { kind: 'tools' };
  }

  if (live.run.afterRun !== undefined) {
    return { kind: 'finishing' };
  }

  return { kind: 'thinking' };
}

export function liveRun(
  clock: Clock | undefined,
  phase: RunPhase,
  activity: string | undefined
): LiveRun | undefined {
  if (!clock) {
    return undefined;
  }

  switch (phase.kind) {
    case 'answering':
    case 'tools':
      return { clock, step: { kind: 'busy' } };
    case 'finishing':
    case 'idle':
      return undefined;
    case 'retrying':
      return { clock, step: { backoff: phase.retry, kind: 'retrying' } };
    case 'thinking':
      return { clock, step: { activity, kind: 'thinking' } };
    default:
      return assertNever(phase);
  }
}
