import { plural } from '@/lib/format';
import type {
  RunFailureReason,
  TranscriptItem,
} from '@earendil-works/pi-durable';
import { useId, useLayoutEffect, useRef, useSyncExternalStore } from 'react';

export type RunEnding = RunFailureReason | 'length_limit' | 'spend_limit';

const runEndingTitles: Record<RunEnding, string> = {
  aborted: 'Stopped',
  faulted: 'Couldn’t finish this answer',
  interrupted: 'Couldn’t finish this answer because Lab restarted',
  length_limit: 'Couldn’t finish within the length limit for one answer',
  model_error: 'Couldn’t get an answer from the model',
  no_model: 'Couldn’t answer because no model is available for this chat',
  nothing_to_answer: 'There was nothing to answer',
  orphaned: 'Couldn’t resume this answer',
  reset: 'The chat was reset before it was answered',
  restart_limit: 'Couldn’t finish this answer after several tries',
  spend_limit: 'Couldn’t finish because this month’s limit was reached',
  turn_limit: 'Couldn’t finish within the tool use limit for one answer',
};

export function quietEnding(
  items: readonly TranscriptItem[]
): RunEnding | undefined {
  const last = items.at(-1);

  const message = last?.kind === 'entry' ? last.entry.model?.at(-1) : undefined;

  if (message?.role === 'toolResult') {
    return 'spend_limit';
  }

  return message?.role === 'assistant' && message.stopReason === 'length'
    ? 'length_limit'
    : undefined;
}

export function runEnding(
  reason: RunEnding,
  { steps, wrote }: { steps: number; wrote: boolean }
) {
  const kept = [
    ...(steps > 0 ? [plural(steps, 'finished step')] : []),
    ...(wrote ? ['the partial answer'] : []),
  ];

  const several = steps > 1 || kept.length > 1;

  return {
    kept:
      kept.length > 0
        ? `${kept.join(' and ')} ${several ? 'are' : 'is'} kept`
        : undefined,
    title: runEndingTitles[reason],
  };
}

const listeners = new Set<() => void>();

let streak = 0;

let slipping: string | undefined;

function subscribe(listener: () => void) {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
}

function settle(failed: string | undefined) {
  slipping = failed !== undefined && streak === 0 ? failed : undefined;
  streak = failed === undefined ? 0 : streak + 1;

  for (const listener of listeners) {
    listener();
  }
}

export function useSlip(running: boolean, failure: RunEnding | undefined) {
  const id = useId();
  const previous = useRef(running);

  const owner = useSyncExternalStore(subscribe, () => slipping);

  useLayoutEffect(() => {
    const ended = previous.current && !running;

    previous.current = running;

    if (ended && failure !== 'aborted') {
      settle(failure && id);
    }
  }, [failure, id, running]);

  return owner === id;
}
