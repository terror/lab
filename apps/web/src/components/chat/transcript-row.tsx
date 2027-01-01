import {
  AssistantMessage,
  type ShownPlan,
} from '@/components/chat/assistant-message';
import { QuietChecks } from '@/components/chat/quiet-checks';
import type { LiveRun } from '@/components/chat/run-phase';
import { SideChips } from '@/components/chat/side-chips';
import { TranscriptNote } from '@/components/chat/transcript-note';
import { UserMessage, VersionSwitcher } from '@/components/chat/user-message';
import type { Versions } from '@/components/chat/versions';
import type { Voice } from '@/components/chat/voices';
import { LoadMore } from '@/components/shared/load-more';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import type { Row } from '@/lib/chat/rows';
import type { Speaker } from '@/lib/chat/speakers';
import {
  ownResults,
  type Progress,
  type Results,
  sameResults,
} from '@/lib/chat/tool-results';
import type { BranchRequest, Side } from '@/lib/data/branches';
import { assertNever } from '@lab/protocol/assert';
import type { RunEnding } from '@lab/protocol/schemas';
import type { Gap } from '@lab/sdk/chat';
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
  asker,
  failed,
  failure,
  hop,
  latest = false,
  live,
  loading,
  onAsk,
  onBranch,
  onEarlier,
  onGap,
  place,
  plan,
  progress,
  results,
  retrying = false,
  row,
  sides,
  slip = false,
  speaker,
  task,
  versions,
}: Voice & {
  failed: boolean;
  failure: RunEnding | undefined;
  hop?: 'done' | 'proud';
  latest?: boolean;
  live: LiveRun | undefined;
  loading: boolean;
  onAsk?: (text: string) => void;
  onBranch?: (request: BranchRequest) => void;
  onEarlier: () => void;
  onGap: (gap: Gap) => void;
  plan?: ShownPlan;
  progress: Progress;
  results: Results;
  retrying?: boolean;
  row: Row;
  sides?: readonly Side[];
  slip?: boolean;
  speaker?: Speaker;
  task?: boolean;
  versions?: Versions;
}) {
  const switcher = versions && <VersionSwitcher {...versions} />;

  switch (row.kind) {
    case 'assistant':
      return (
        <AssistantMessage
          asker={asker}
          failure={failure}
          hop={hop}
          latest={latest}
          live={live}
          onBranch={onBranch}
          plan={plan}
          progress={progress}
          results={results}
          retrying={retrying}
          row={row}
          sides={sides && <SideChips sides={sides} />}
          slip={slip}
          task={task}
          versions={switcher}
        />
      );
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
