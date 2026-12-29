import {
  AssistantMessage,
  type ShownPlan,
} from '@/components/chat/assistant-message';
import { QuietChecks } from '@/components/chat/quiet-checks';
import type { Backoff } from '@/components/chat/run-facts';
import { SideChips } from '@/components/chat/side-chips';
import { TranscriptNote } from '@/components/chat/transcript-note';
import { UserMessage, VersionSwitcher } from '@/components/chat/user-message';
import type { Versions } from '@/components/chat/versions';
import type { Voice } from '@/components/chat/voices';
import { LoadMore } from '@/components/shared/load-more';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import type { Clock } from '@/lib/chat/presence';
import type { Row } from '@/lib/chat/rows';
import type { Speaker } from '@/lib/chat/speakers';
import {
  ownResults,
  type Progress,
  type Results,
  sameResults,
} from '@/lib/chat/tool-results';
import { answerEnd } from '@/lib/chat/transcript';
import type { BranchRequest, Side } from '@/lib/data/branches';
import type { Gap } from '@/lib/data/conversation-stream';
import { type ModelChoice } from '@/lib/data/models';
import { assertNever } from '@lab/protocol/assert';
import type { RunEnding } from '@lab/protocol/schemas';
import { type ComponentProps, memo, useState } from 'react';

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

export const TranscriptRow = memo(function TranscriptRow({
  results,
  row,
  ...props
}: ComponentProps<typeof RowContent>) {
  const own = useOwnResults(row, results);

  return <RowContent {...props} results={own} row={row} />;
});

const RowContent = memo(function RowContent({
  activity,
  asker,
  backoff,
  clock,
  failed,
  failure,
  hop,
  latest = false,
  loading,
  onAsk,
  onBranch,
  onEarlier,
  onFork,
  onGap,
  onQuote,
  onSide,
  place,
  plan,
  progress,
  results,
  retrying = false,
  row,
  sides,
  slip = false,
  speaker,
  versions,
  working,
}: Voice & {
  activity: string | undefined;
  backoff: Backoff | undefined;
  clock: Clock | undefined;
  failed: boolean;
  failure: RunEnding | undefined;
  hop?: 'done' | 'proud';
  latest?: boolean;
  loading: boolean;
  onAsk?: (text: string) => void;
  onBranch?: (request: BranchRequest) => void;
  onEarlier: () => void;
  onFork?: (request: BranchRequest) => void;
  onGap: (gap: Gap) => void;
  onQuote?: (text: string) => void;
  onSide?: (after: number, text: string) => void;
  plan?: ShownPlan;
  progress: Progress;
  results: Results;
  retrying?: boolean;
  row: Row;
  sides?: readonly Side[];
  slip?: boolean;
  speaker?: Speaker;
  versions?: Versions;
  working: boolean;
}) {
  const switcher = versions && <VersionSwitcher {...versions} />;

  switch (row.kind) {
    case 'assistant': {
      const saved = row.state === 'saved' ? row : undefined;

      const retry =
        onBranch && saved
          ? (model?: ModelChoice) =>
              onBranch({ entryId: saved.entryId, kind: 'retry', model })
          : undefined;

      const fork =
        onFork && saved
          ? () => onFork({ entryId: answerEnd(saved), kind: 'fork' })
          : undefined;

      const side =
        onSide && saved
          ? (text: string) => onSide(answerEnd(saved), text)
          : undefined;

      return (
        <AssistantMessage
          activity={activity}
          asker={asker}
          backoff={backoff}
          clock={clock}
          entryId={saved?.entryId}
          failure={failure}
          hop={hop}
          latest={latest}
          model={saved?.model}
          onFork={fork}
          onQuote={onQuote}
          onRetry={retry}
          onSide={side}
          parts={row.parts}
          plan={plan}
          progress={progress}
          results={results}
          retrying={retrying}
          rounds={row.rounds}
          sides={sides && <SideChips sides={sides} />}
          slip={slip}
          span={row.span}
          streaming={row.state === 'streaming'}
          versions={switcher}
          working={working}
        />
      );
    }
    case 'checks':
      return <QuietChecks row={row} />;
    case 'compaction':
      return <TranscriptNote>Earlier messages summarized</TranscriptNote>;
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
          latest={latest}
          onAsk={onAsk}
          onEdit={
            onBranch &&
            ((content) =>
              onBranch({ content, entryId: row.entryId, kind: 'edit' }))
          }
          place={place}
          sent={row.sent}
          speaker={speaker}
          versions={switcher}
        />
      );
    default:
      return assertNever(row);
  }
});
