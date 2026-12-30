import { RunFailure } from '@/components/chat/assistant-message';
import { MessageActions, type Retry } from '@/components/chat/message-actions';
import { Summarizing } from '@/components/chat/run';
import { TranscriptRow } from '@/components/chat/transcript-row';
import type { useTranscript } from '@/components/chat/transcript-state';
import { Message, MessageContent } from '@/components/ui/message';
import { MessageScrollerItem } from '@/components/ui/message-scroller';
import { Skeleton } from '@/components/ui/skeleton';
import type { Row } from '@/lib/chat/rows';
import { ToolConversation, ToolHistory } from '@/lib/chat/tool-history';
import type { Progress } from '@/lib/chat/tool-results';
import { type ModelChoice } from '@/lib/data/models';
import { type ComponentProps, Fragment, type ReactNode } from 'react';

const noProgress: Progress = new Map();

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
  | 'asker'
  | 'hop'
  | 'latest'
  | 'onAsk'
  | 'onBranch'
  | 'place'
  | 'plan'
  | 'retrying'
  | 'sides'
  | 'slip'
  | 'speaker'
  | 'versions'
>;

export function Transcript({
  children,
  extras,
  held = 0,
  id,
  item,
  mark,
  model,
  note,
  onRetry,
  renderUser,
  transcript,
}: {
  children?: ReactNode;
  extras?: (row: Row) => RowExtras;
  held?: number;
  id: number;
  item: (
    keyed: { key: string; row: Row },
    index: number
  ) => Omit<ComponentProps<typeof MessageScrollerItem>, 'children'>;
  mark?: ComponentProps<typeof RunFailure>['mark'];
  model?: ModelChoice;
  note?: { after?: string; content: ReactNode };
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

  const asked = rows.findLast(({ row }) => row.kind === 'user')?.row;

  return (
    <ToolConversation value={id}>
      <ToolHistory value={history}>
        {held === 0 && note && note.after === undefined && note.content}
        {rows.slice(held).map(({ key, row }, index) => (
          <Fragment key={key}>
            <MessageScrollerItem
              messageId={key}
              {...item({ key, row }, index + held)}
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
            {note?.after === key && (
              <MessageScrollerItem messageId='note'>
                {note.content}
              </MessageScrollerItem>
            )}
          </Fragment>
        ))}
        {summarizing && <Summarizing />}
        {failure !== undefined && failedReply === undefined && (
          <Message>
            <MessageContent className='gap-3 text-base'>
              <RunFailure
                mark={mark}
                provider={model?.provider}
                reason={failure}
              />
              {onRetry && failure !== 'nothing_to_answer' && (
                <MessageActions
                  entryId={asked?.kind === 'user' ? asked.entryId : undefined}
                  latest
                  model={model}
                  onRetry={onRetry}
                  failed={failure !== 'aborted'}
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
