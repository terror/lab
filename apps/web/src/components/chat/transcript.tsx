import {
  AssistantMessage,
  RunFailure,
  type ShownPlan,
} from '@/components/chat/assistant-message';
import { MessageActions, type Retry } from '@/components/chat/message-actions';
import { QuietChecks } from '@/components/chat/quiet-checks';
import { Summarizing } from '@/components/chat/run';
import type { Backoff } from '@/components/chat/run-facts';
import { UserMessage, VersionSwitcher } from '@/components/chat/user-message';
import { LoadMore } from '@/components/shared/load-more';
import { ToolConversation, ToolHistory } from '@/components/tools';
import { Button } from '@/components/ui/button';
import { Message, MessageContent } from '@/components/ui/message';
import { MessageScrollerItem } from '@/components/ui/message-scroller';
import { Skeleton } from '@/components/ui/skeleton';
import type { Clock } from '@/lib/chat/presence';
import { quietEnding } from '@/lib/chat/run-failure';
import { runPhase } from '@/lib/chat/run-phase';
import { runTiming } from '@/lib/chat/spans';
import {
  cachedRows,
  foldChecks,
  type Gap,
  keyRows,
  mergeReplies,
  ownResults,
  type Part,
  type Progress,
  type Results,
  type Row,
  sameResults,
  streamRows,
  toolHistory,
  toolProgress,
  toolResults,
  type Versions,
  visible,
} from '@/lib/chat/transcript';
import { useConversation } from '@/lib/data/conversation-stream';
import { type BranchRequest } from '@/lib/data/conversations';
import { type ModelChoice } from '@/lib/data/models';
import type { InboxState, LiveState } from '@earendil-works/pi-durable';
import { assertNever } from '@lab/server/assert';
import { chatActivity } from '@lab/server/schemas';
import type { RunEnding } from '@lab/server/schemas';
import { useMutation } from '@tanstack/react-query';
import {
  type ComponentProps,
  memo,
  type ReactNode,
  type RefObject,
  useMemo,
  useState,
} from 'react';
import { flushSync } from 'react-dom';

const noParts: readonly Part[] = [];

const noProgress: Progress = new Map();

function LoadRow({
  failed,
  label,
  loading,
  onLoad,
}: {
  failed: boolean;
  label: string;
  loading: boolean;
  onLoad: () => void;
}) {
  if (failed) {
    return (
      <div className='flex justify-center'>
        <Button disabled={loading} onClick={onLoad} size='sm' variant='ghost'>
          {label}
        </Button>
      </div>
    );
  }

  return (
    <div aria-busy={loading} className='flex h-8 flex-col justify-center gap-2'>
      {loading ? (
        <>
          <span className='sr-only'>Loading messages</span>
          <Skeleton className='w-2/3' />
          <Skeleton className='w-1/2' />
        </>
      ) : (
        <LoadMore onLoadMore={onLoad} />
      )}
    </div>
  );
}

function useOwnResults(row: Row, results: Results): Results {
  const own = ownResults(row, results);

  const [shown, setShown] = useState(own);

  if (sameResults(shown, own)) {
    return shown;
  }

  setShown(own);

  return own;
}

const TranscriptRow = memo(function TranscriptRow({
  results,
  row,
  ...props
}: ComponentProps<typeof RowContent>) {
  const own = useOwnResults(row, results);

  return <RowContent {...props} results={own} row={row} />;
});

const RowContent = memo(function RowContent({
  activity,
  backoff,
  clock,
  failed,
  failure,
  hop,
  latest = false,
  loading,
  onBranch,
  onEarlier,
  onGap,
  plan,
  progress,
  results,
  retrying = false,
  row,
  slip = false,
  versions,
  working,
}: {
  activity: string | undefined;
  backoff: Backoff | undefined;
  clock: Clock | undefined;
  failed: boolean;
  failure: RunEnding | undefined;
  hop?: 'done' | 'proud';
  latest?: boolean;
  loading: boolean;
  onBranch?: (request: BranchRequest) => void;
  onEarlier: () => void;
  onGap: (gap: Gap) => void;
  plan?: ShownPlan;
  progress: Progress;
  results: Results;
  retrying?: boolean;
  row: Row;
  slip?: boolean;
  versions?: Versions;
  working: boolean;
}) {
  const switcher = versions && <VersionSwitcher {...versions} />;

  switch (row.kind) {
    case 'assistant': {
      const { entryId } = row;

      const retry =
        onBranch && entryId !== undefined
          ? (model?: ModelChoice) => onBranch({ entryId, kind: 'retry', model })
          : undefined;

      return (
        <AssistantMessage
          activity={activity}
          backoff={backoff}
          clock={clock}
          failure={failure}
          hop={hop}
          latest={latest}
          model={row.model}
          onRetry={retry}
          parts={row.parts}
          plan={plan}
          progress={progress}
          results={results}
          retrying={retrying}
          rounds={row.rounds}
          slip={slip}
          span={row.span}
          streaming={row.streaming ?? false}
          versions={switcher}
          working={working}
        />
      );
    }
    case 'checks':
      return <QuietChecks row={row} />;
    case 'compaction':
      return (
        <div className='flex items-center gap-3 text-xs text-muted-foreground'>
          <span className='h-px flex-1 bg-border' />
          Earlier messages summarized
          <span className='h-px flex-1 bg-border' />
        </div>
      );
    case 'earlier':
      return (
        <LoadRow
          failed={failed}
          label='Load earlier messages'
          loading={loading}
          onLoad={onEarlier}
        />
      );
    case 'gap':
      return (
        <LoadRow
          failed={failed}
          label='Load missing messages'
          loading={loading}
          onLoad={() => onGap(row.gap)}
        />
      );
    case 'user':
      return (
        <UserMessage
          bubble={row.bubble}
          entryId={row.entryId}
          onEdit={
            onBranch &&
            ((content) =>
              onBranch({ content, entryId: row.entryId, kind: 'edit' }))
          }
          versions={switcher}
        />
      );
    default:
      return assertNever(row);
  }
});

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
  viewport: RefObject<HTMLElement | null>
) {
  const { fillGap, loadEarlier, loadTo, pulse, view } = stream;

  const earlier = useMutation({
    mutationFn: () =>
      loadEarlier((update) => keepPlace(viewport.current, update)),
  });

  const gap = useMutation({ mutationFn: fillGap });

  const back = useMutation({
    mutationFn: (entryId: number) =>
      loadTo(entryId, (update) => keepPlace(viewport.current, update)),
  });

  const live = view?.docs['pi.live'] as LiveState | undefined;

  const partial = live?.generation?.message?.content ?? noParts;

  const results = useMemo(() => toolResults(view?.items ?? []), [view?.items]);

  const merged = useMemo(
    () =>
      mergeReplies((view?.items ?? []).flatMap((item) => cachedRows(id, item))),
    [id, view?.items]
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

  const phase = runPhase(live, visible(partial));

  const state = chatActivity(
    live,
    view?.docs['pi.inbox'] as InboxState | undefined
  );

  const running = state === 'asking' || state === 'running';

  const rows = useMemo(
    () => streamRows(keyed, partial, running),
    [keyed, partial, running]
  );

  const progress = useMemo(() => toolProgress(live?.tools), [live?.tools]);

  const first = live?.run?.first;

  const requested = live?.generation?.message?.timestamp;

  const timing = useMemo(
    () =>
      running
        ? runTiming(committed, results, {
            first,
            requested,
            seen: { at: pulse.began, fresh: pulse.fresh },
          })
        : undefined,
    [committed, first, pulse.began, pulse.fresh, requested, results, running]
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

  const last = rows.at(-1)?.row;

  const failure =
    live?.runFailure?.reason ??
    (running ? undefined : quietEnding(view?.items ?? []));

  return {
    activity: phase.kind === 'thinking' ? pulse.status : undefined,
    backoff: phase.kind === 'retrying' ? phase.retry : undefined,
    busy: running && phase.kind !== 'finishing',
    clock,
    committed,
    earlier,
    failedReply:
      failure !== undefined && last?.kind === 'assistant' ? last : undefined,
    failure,
    gap,
    history,
    items: view?.items,
    keyed: keyed.rows,
    last,
    latest: committed.findLast(({ kind }) => kind === 'assistant'),
    loadTo: back.mutate,
    loading: earlier.isPending || gap.isPending || back.isPending,
    onEarlier: earlier.mutate,
    onGap: gap.mutate,
    progress,
    results,
    rows,
    running,
    stalled: state === 'stalled',
    summarizing: !running && (live?.compactions?.length ?? 0) > 0,
  };
}

export function LoadingMessages() {
  return (
    <div
      aria-busy='true'
      className='flex animate-in flex-col gap-2 duration-base fade-in'
    >
      <span className='sr-only'>Loading messages</span>
      <Skeleton className='mb-6 h-10 w-1/3 self-end rounded-2xl' />
      <Skeleton className='w-2/3' />
      <Skeleton className='w-1/2' />
    </div>
  );
}

type RowProps = ComponentProps<typeof TranscriptRow>;

type RowExtras = Pick<
  RowProps,
  'hop' | 'latest' | 'onBranch' | 'plan' | 'retrying' | 'slip' | 'versions'
>;

export function Transcript({
  children,
  extras,
  id,
  item,
  mark,
  model,
  onRetry,
  renderUser,
  transcript,
}: {
  children?: ReactNode;
  extras?: (row: Row) => RowExtras;
  id: number;
  item: (
    keyed: { key: string; row: Row },
    index: number
  ) => Omit<ComponentProps<typeof MessageScrollerItem>, 'children'>;
  mark?: ComponentProps<typeof RunFailure>['mark'];
  model?: ModelChoice;
  onRetry?: Retry;
  renderUser?: (row: Extract<Row, { kind: 'user' }>) => ReactNode;
  transcript: ReturnType<typeof useTranscript>;
}) {
  const {
    activity,
    backoff,
    busy,
    clock,
    earlier,
    failedReply,
    failure,
    gap,
    history,
    last,
    loading,
    onEarlier,
    onGap,
    progress,
    results,
    rows,
    summarizing,
  } = transcript;

  return (
    <ToolConversation value={id}>
      <ToolHistory value={history}>
        {rows.map(({ key, row }, index) => (
          <MessageScrollerItem
            key={key}
            messageId={key}
            {...item({ key, row }, index)}
          >
            {renderUser && row.kind === 'user' ? (
              renderUser(row)
            ) : (
              <TranscriptRow
                activity={row === last ? activity : undefined}
                backoff={row === last ? backoff : undefined}
                clock={busy && row === last ? clock : undefined}
                failed={earlier.isError || gap.isError}
                failure={row === failedReply ? failure : undefined}
                loading={loading}
                onEarlier={onEarlier}
                onGap={onGap}
                progress={row === last ? progress : noProgress}
                results={results}
                row={row}
                working={busy && row === last}
                {...extras?.(row)}
              />
            )}
          </MessageScrollerItem>
        ))}
        {summarizing && <Summarizing />}
        {failure !== undefined && failedReply === undefined && (
          <Message>
            <MessageContent className='gap-3 text-base'>
              <RunFailure mark={mark} reason={failure} />
              {onRetry && failure !== 'nothing_to_answer' && (
                <MessageActions
                  latest
                  model={model}
                  onRetry={onRetry}
                  spin={failure === 'aborted'}
                  text=''
                  versions={undefined}
                />
              )}
            </MessageContent>
          </Message>
        )}
        {children}
      </ToolHistory>
    </ToolConversation>
  );
}
