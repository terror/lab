import type { Clock } from '@/lib/chat/presence';
import type { LiveState } from '@earendil-works/pi-durable';

export type Backoff = { at: number; error: string };

export type LiveRun = {
  clock: Clock;
  step:
    | { activity?: string; kind: 'thinking' }
    | { backoff: Backoff; kind: 'retrying' }
    | { kind: 'busy' };
};

export function liveRun(
  clock: Clock | undefined,
  live: LiveState | undefined,
  answering: boolean,
  activity: string | undefined
): LiveRun | undefined {
  if (!clock || live?.run === undefined) {
    return undefined;
  }

  const backoff = live.generation?.retry;

  if (backoff) {
    return { clock, step: { backoff, kind: 'retrying' } };
  }

  if (answering || live.tools?.some(({ status }) => status !== 'done')) {
    return { clock, step: { kind: 'busy' } };
  }

  return live.run.afterRun === undefined
    ? { clock, step: { activity, kind: 'thinking' } }
    : undefined;
}
