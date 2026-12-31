import { plural } from '@/lib/format';
import type { TranscriptItem } from '@earendil-works/pi-durable';
import { runEndingTitles } from '@lab/protocol/alerts';
import { type RunEnding, messageEnding } from '@lab/protocol/schemas';
import { createAtom, useSelector } from '@tanstack/react-store';
import { useId, useLayoutEffect, useRef } from 'react';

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

type Failures = { slipping: string | undefined; streak: number };

const failures = createAtom<Failures>({ slipping: undefined, streak: 0 });

function settle(failed: string | undefined) {
  failures.set(({ streak }) =>
    failed === undefined
      ? { slipping: undefined, streak: 0 }
      : { slipping: streak === 0 ? failed : undefined, streak: streak + 1 }
  );
}

export function useSlip(running: boolean, failure: RunEnding | undefined) {
  const id = useId();
  const previous = useRef(running);

  const slipped = useSelector(failures, ({ slipping }) => slipping === id);

  useLayoutEffect(() => {
    const ended = previous.current && !running;

    previous.current = running;

    if (ended && failure !== 'aborted') {
      settle(failure && id);
    }
  }, [failure, id, running]);

  return slipped;
}
