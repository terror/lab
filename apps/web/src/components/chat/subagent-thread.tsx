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
import { useConversation } from '@/lib/data/conversation-stream';
import { cn } from '@/lib/utils';
import { useCallback, useRef, useState } from 'react';

function Brief({ text }: { text: string }) {
  const [whole, setWhole] = useState(false);

  const [clamped, setClamped] = useState(false);

  const measure = useCallback((node: HTMLDivElement | null) => {
    if (node) {
      setClamped(node.scrollHeight > node.clientHeight);
    }
  }, []);

  return (
    <div className='flex flex-col items-end gap-1.5'>
      <span className='px-1 text-xs text-muted-foreground'>Brief from Lab</span>
      <Bubble align='end'>
        <BubbleContent
          className={cn(
            'rounded-2xl px-4 whitespace-pre-wrap',
            !whole && 'line-clamp-4'
          )}
          ref={measure}
        >
          {text}
        </BubbleContent>
      </Bubble>
      {(clamped || whole) && (
        <FooterButton onClick={() => setWhole(!whole)}>
          {whole ? 'Show less' : 'Show more'}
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
            spacerClassName={cn(!transcript.running && 'hidden!')}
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
