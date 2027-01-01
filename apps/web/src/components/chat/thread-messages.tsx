import { AskCard } from '@/components/asks/needs-you';
import { useKeepPlace } from '@/components/chat/keep-place';
import { QueuedMessages } from '@/components/chat/queued-messages';
import { RunHead } from '@/components/chat/run';
import type { useThread } from '@/components/chat/thread-state';
import { LoadingMessages, Transcript } from '@/components/chat/transcript';
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerViewport,
} from '@/components/ui/message-scroller';
import { AnswerActions } from '@/lib/chat/answer-actions';
import { Choose } from '@/lib/chat/choose';
import { cn } from '@/lib/utils';
import type { ComponentProps, RefObject } from 'react';

type TranscriptProps = ComponentProps<typeof Transcript>;

export function ThreadMessages({
  actions,
  chat,
  className,
  extras,
  held,
  item,
  label,
  note,
  onRetry,
  thread,
  viewport,
}: {
  actions: ComponentProps<typeof AnswerActions>['value'];
  chat: 'main' | 'side';
  className: string;
  extras?: TranscriptProps['extras'];
  held?: TranscriptProps['held'];
  item: TranscriptProps['item'];
  label: string;
  note?: TranscriptProps['note'];
  onRetry: TranscriptProps['onRetry'];
  thread: ReturnType<typeof useThread>;
  viewport: RefObject<HTMLDivElement | null>;
}) {
  const { anchor, id, transcript } = thread;

  useKeepPlace(viewport);

  return (
    <MessageScroller className='flex-1'>
      <MessageScrollerViewport
        aria-label={label}
        data-chat={chat}
        ref={viewport}
      >
        <MessageScrollerContent
          className={className}
          spacerClassName={cn(
            !transcript.running &&
              'h-0! transition-height duration-slow ease-out motion-reduce:transition-none'
          )}
        >
          <AnswerActions value={actions}>
            <Choose value={thread.choose}>
              <AskCard value={thread.card}>
                <RunHead value={thread.head}>
                  <Transcript
                    extras={(row) => ({
                      ...thread.extras(row),
                      ...extras?.(row),
                    })}
                    held={held}
                    id={id}
                    item={(keyed, index) => ({
                      scrollAnchor: keyed.row === anchor && !transcript.loading,
                      ...item(keyed, index),
                    })}
                    mark={thread.mark}
                    model={thread.model}
                    note={note}
                    onRetry={onRetry}
                    transcript={transcript}
                  >
                    {!thread.opened && <LoadingMessages />}
                    <QueuedMessages
                      id={id}
                      inbox={thread.inbox}
                      onSend={thread.onRetry}
                      speakerOf={thread.speakerOf}
                      stalled={transcript.stalled}
                    />
                  </Transcript>
                </RunHead>
              </AskCard>
            </Choose>
          </AnswerActions>
        </MessageScrollerContent>
      </MessageScrollerViewport>
      <MessageScrollerButton
        className='rounded-full shadow-md ring-1 ring-foreground/10'
        size='icon'
      />
    </MessageScroller>
  );
}
