import { useQuoteMark } from '@/components/chat/quote-mark';
import { SelectionMenu } from '@/components/chat/selection-menu';
import { ThreadMessages } from '@/components/chat/thread-messages';
import { useThread } from '@/components/chat/thread-state';
import { LoadingMessages } from '@/components/chat/transcript';
import { useTranscript } from '@/components/chat/transcript-state';
import { Composer } from '@/components/composer/composer';
import { LoadError } from '@/components/shared/load-error';
import { Unavailable } from '@/components/shared/unavailable';
import { MessageScrollerProvider } from '@/components/ui/message-scroller';
import { splitQuotes } from '@/lib/chat/quotes';
import { useConversation } from '@/lib/data/conversation-stream';
import {
  refreshSummary,
  useConversationSummary,
} from '@/lib/data/conversations';
import { focusAtEnd } from '@/lib/focus';
import { useMediaQuery } from '@/lib/media';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef } from 'react';

function SideMessages({
  after,
  answer,
  id,
  onQuote,
}: {
  after: number;
  answer: string | undefined;
  id: number;
  onQuote: (text: string) => void;
}) {
  const stream = useConversation(id);

  const viewport = useRef<HTMLDivElement>(null);

  const transcript = useTranscript(id, stream, viewport, after);

  const thread = useThread({ id, stream, transcript });

  const opening = transcript.committed[0];

  const asked = opening?.kind === 'user' ? opening.bubble.text : '';

  const quotes = useMemo(() => splitQuotes(asked).quotes, [asked]);

  useQuoteMark(answer, quotes);

  const answerActions = useMemo(() => ({ onQuote }), [onQuote]);

  const touch = useMediaQuery('(pointer: coarse)');

  const { inputRef } = thread.composer;

  useEffect(() => {
    if (!touch) {
      focusAtEnd(inputRef.current);
    }
  }, [inputRef, touch]);

  return (
    <>
      <SelectionMenu chat='side' onQuote={thread.quote} />
      <ThreadMessages
        actions={answerActions}
        chat='side'
        className='px-6 py-6'
        item={() => ({ eager: true })}
        label='Side chat transcript'
        onRetry={thread.onRetry}
        thread={thread}
        viewport={viewport}
      />
      <div className='relative px-4 pb-safe-4' data-lifts=''>
        {thread.dock}
        <Composer {...thread.composer} />
      </div>
    </>
  );
}

export function SideThread({
  answer,
  chat,
  id,
  listed,
  onQuote,
}: {
  answer: string | undefined;
  chat: number;
  id: number;
  listed: string | null | undefined;
  onQuote: (text: string) => void;
}) {
  const queryClient = useQueryClient();

  const summary = useConversationSummary(id);

  const { data } = summary;

  const renamed = Boolean(data?.title) && data?.title !== listed;

  useEffect(() => {
    if (renamed) {
      void refreshSummary(queryClient, chat);
    }
  }, [chat, queryClient, renamed]);

  if (data === null) {
    return <Unavailable subject='chat' />;
  }

  if (data === undefined && summary.errorUpdateCount > 0) {
    return (
      <div className='flex flex-1 items-center justify-center px-6'>
        <LoadError onRetry={() => summary.refetch()} subject='this chat' />
      </div>
    );
  }

  if (data === undefined) {
    return (
      <div className='px-6 py-6'>
        <LoadingMessages />
      </div>
    );
  }

  return (
    <MessageScrollerProvider>
      <SideMessages
        after={data.origin?.after ?? 0}
        answer={answer}
        id={id}
        onQuote={onQuote}
      />
    </MessageScrollerProvider>
  );
}
