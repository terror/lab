import { plural } from '@/lib/format';
import type { TranscriptItem } from '@earendil-works/pi-durable';
import { runEndingTitles } from '@lab/client/alerts';
import { type RunEnding, messageEnding } from '@lab/protocol/schemas';
import { useId, useLayoutEffect, useRef, useSyncExternalStore } from 'react';

export function quietEnding(items: readonly TranscriptItem[]) {
  const last = items.at(-1);

  return messageEnding(
    last?.kind === 'entry' ? last.entry.model?.at(-1) : undefined
  );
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
