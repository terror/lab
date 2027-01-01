import { LoadingMessages, Transcript } from '@/components/chat/transcript';
import { useTranscript } from '@/components/chat/transcript-state';
import { FooterButton } from '@/components/tools/previews';
import { Bubble, BubbleContent } from '@/components/ui/bubble';
import {
  MessageScroller,
  MessageScrollerContent,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from '@/components/ui/message-scroller';
import { useClamped } from '@/components/ui/use-clamped';
import { useConversation } from '@/lib/data/conversation-stream';
import { cn } from '@/lib/utils';
import { useRef } from 'react';

function Brief({ text }: { text: string }) {
  const { cut, expanded, ref, toggle } = useClamped<HTMLDivElement>();

  return (
    <div className='flex flex-col items-end gap-1.5'>
      <span className='px-1 text-xs text-muted-foreground'>Brief from Lab</span>
      <Bubble align='end'>
        <BubbleContent
          className={cn(
            'rounded-2xl px-4 whitespace-pre-wrap',
            !expanded && 'line-clamp-4'
          )}
          ref={ref}
        >
          {text}
        </BubbleContent>
      </Bubble>
      {cut && (
        <FooterButton onClick={toggle}>
          {expanded ? 'Show less' : 'Show more'}
        </FooterButton>
      )}
    </div>
  );
}

export function SubagentThread({ agent, id }: { agent: number; id: number }) {
  const stream = useConversation(id, agent);

  const viewport = useRef<HTMLDivElement>(null);

  const transcript = useTranscript(agent, stream, viewport);

  return (
    <MessageScrollerProvider>
      <MessageScroller className='flex-1'>
        <MessageScrollerViewport
          aria-label='Subagent transcript'
          ref={viewport}
        >
          <MessageScrollerContent
            className='px-6 py-6'
            spacerClassName={cn(
              !transcript.running &&
                'h-0! transition-height duration-slow ease-out motion-reduce:transition-none'
            )}
          >
            <Transcript
              id={agent}
              item={({ row }) => ({ eager: row.kind === 'user' })}
              transcript={transcript}
              renderUser={({ bubble }) => <Brief text={bubble.text} />}
            >
              {stream.view === undefined && <LoadingMessages />}
            </Transcript>
          </MessageScrollerContent>
        </MessageScrollerViewport>
      </MessageScroller>
    </MessageScrollerProvider>
  );
}
