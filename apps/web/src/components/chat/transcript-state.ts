import { quietEnding } from '@/components/chat/run-failure';
import { liveRun, runPhase } from '@/components/chat/run-phase';
import {
  foldChecks,
  itemsAfter,
  keyRows,
  mergeReplies,
  streamRows,
} from '@/components/chat/shown-rows';
import { runTiming } from '@/components/chat/spans';
import { type Part, visible } from '@/lib/chat/parts';
import { cachedRows } from '@/lib/chat/rows';
import {
  toolHistory,
  toolProgress,
  toolResults,
} from '@/lib/chat/tool-results';
import type { useConversation } from '@/lib/data/conversation-stream';
import { chatActivity, inboxState, liveState } from '@lab/protocol/activity';
import { failureEnding } from '@lab/protocol/failure';
import { useMutation } from '@tanstack/react-query';
import { type RefObject, useMemo } from 'react';
import { flushSync } from 'react-dom';

const noParts: readonly Part[] = [];

function keepPlace(viewport: HTMLElement | null, update: () => void) {
  if (!viewport) {
    update();
    return;
  }

  const below = viewport.scrollHeight - viewport.scrollTop;

  flushSync(update);

  viewport.scrollTop = viewport.scrollHeight - below;
}

export function useTranscript(
  id: number,
  stream: ReturnType<typeof useConversation>,
  viewport: RefObject<HTMLElement | null>,
  after = 0
) {
  const { fillGap, loadEarlier, loadTo, pulse, view } = stream;

  const all = view?.items;

  const items = useMemo(() => all && itemsAfter(all, after), [after, all]);

  const earlier = useMutation({
    mutationFn: () =>
      loadEarlier((update) => keepPlace(viewport.current, update)),
  });

  const gap = useMutation({ mutationFn: fillGap });

  const back = useMutation({
    mutationFn: (entryId: number) =>
      loadTo(entryId, (update) => keepPlace(viewport.current, update)),
  });

  const live = liveState(view);

  const partial = live?.generation?.message?.content ?? noParts;

  const results = useMemo(() => toolResults(items ?? []), [items]);

  const merged = useMemo(
    () => mergeReplies((items ?? []).flatMap((item) => cachedRows(id, item))),
    [id, items]
  );

  const committed = useMemo(
    () => foldChecks(merged, results),
    [merged, results]
  );

  const history = useMemo(
    () => toolHistory(merged, results),
    [merged, results]
  );

  const keyed = useMemo(() => keyRows(committed), [committed]);

  const phase = useMemo(
    () => runPhase(live, visible(partial)),
    [live, partial]
  );

  const state = chatActivity(live, inboxState(view));

  const running = state === 'asking' || state === 'running';

  const rows = useMemo(
    () => streamRows(keyed, partial, running),
    [keyed, partial, running]
  );

  const progress = useMemo(() => toolProgress(live?.tools), [live?.tools]);

  const first = live?.run?.first;

  const requested = live?.generation?.message?.timestamp;

  const { began, fresh } = pulse.run;

  const status = pulse.run.kind === 'running' ? pulse.run.status : undefined;

  const timing = useMemo(
    () =>
      running
        ? runTiming(committed, results, {
            first,
            requested,
            seen: { at: began, fresh },
          })
        : undefined,
    [began, committed, first, fresh, requested, results, running]
  );

  const clock = useMemo(
    () =>
      timing && {
        at: pulse.at,
        linked: pulse.open,
        start: timing.start,
        waited: timing.waited,
      },
    [pulse.at, pulse.open, timing]
  );

  const run = useMemo(
    () => liveRun(clock, phase, status),
    [clock, phase, status]
  );

  const last = rows.at(-1)?.row;

  const quiet = running ? undefined : quietEnding(items ?? []);

  const failure = live?.runFailure ? failureEnding(live.runFailure) : quiet;

  return {
    after,
    committed,
    earlier,
    failedReply:
      failure !== undefined && last?.kind === 'assistant' ? last : undefined,
    failure,
    gap,
    history,
    items,
    keyed: keyed.rows,
    last,
    latest: committed.findLast(({ kind }) => kind === 'assistant'),
    live: run,
    loadTo: back.mutate,
    loading: earlier.isPending || gap.isPending || back.isPending,
    onEarlier: earlier.mutate,
    onGap: gap.mutate,
    progress,
    reply: last?.kind === 'assistant' ? last : undefined,
    results,
    rows,
    running,
    stalled: state === 'stalled',
    summarizing: !running && (live?.compactions?.length ?? 0) > 0,
  };
}
