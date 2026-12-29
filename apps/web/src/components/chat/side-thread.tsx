import { AskCard } from '@/components/asks/needs-you';
import { useCommandContext } from '@/components/chat/command-context';
import { useConversationComposer } from '@/components/chat/conversation-composer';
import { QueuedMessages } from '@/components/chat/queued-messages';
import { RunHead } from '@/components/chat/run';
import { useRunDock } from '@/components/chat/run-dock';
import { useRunEnd } from '@/components/chat/run-end';
import { questionOf } from '@/components/chat/run-facts';
import { useRunRetry } from '@/components/chat/run-retry';
import { SelectionMenu } from '@/components/chat/selection-menu';
import { useShownPlan } from '@/components/chat/shown-plan';
import { LoadingMessages, Transcript } from '@/components/chat/transcript';
import { useTranscript } from '@/components/chat/transcript-state';
import { Composer } from '@/components/composer/composer';
import { Unavailable } from '@/components/shared/unavailable';
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from '@/components/ui/message-scroller';
import { AnswerActions } from '@/lib/chat/answer-actions';
import { Choose } from '@/lib/chat/choose';
import { chosenModel } from '@/lib/chat/chosen-model';
import { useQuoteMark } from '@/lib/chat/quote-mark';
import { splitQuotes } from '@/lib/chat/quotes';
import { ownsPlan } from '@/lib/chat/rows';
import { steps } from '@/lib/chat/spans';
import { useSpeakers } from '@/lib/chat/speakers';
import { useConversation } from '@/lib/data/conversation-stream';
import {
  refreshSummary,
  useConversationSummary,
} from '@/lib/data/conversations';
import { focusAtEnd } from '@/lib/focus';
import { useMediaQuery } from '@/lib/media';
import { cn } from '@/lib/utils';
import { agentState, inboxState } from '@lab/protocol/activity';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef } from 'react';

const ignore = () => undefined;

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

  const { plan, view } = stream;

  const viewport = useRef<HTMLDivElement>(null);

  const transcript = useTranscript(id, stream, viewport, after);

  const {
    busy,
    committed,
    failedReply,
    failure,
    latest,
    loading,
    progress,
    reply,
    results,
    rows,
    running,
    stalled,
  } = transcript;

  const speakerOf = useSpeakers(id);

  const commandContext = useCommandContext(id, committed);

  const model = chosenModel(agentState(view));

  const ledger = useMemo(
    () => (reply ? steps(reply.parts, reply.rounds ?? [], results) : []),
    [reply, results]
  );

  const { choose, quote, ...composer } = useConversationComposer(
    id,
    busy ? questionOf(ledger, progress, results) : undefined,
    ignore,
    false
  );

  const shownPlan = useShownPlan(plan, running);

  useRunEnd(id, view !== undefined, running);

  const { mark, onRetry, slip } = useRunRetry(id, running, failure);

  const { card, dock, head, hop } = useRunDock(transcript, ledger);

  const anchor = committed.findLast(({ kind }) => kind === 'user');

  const opening = committed[0];

  const asked = opening?.kind === 'user' ? opening.bubble.text : '';

  const quotes = useMemo(() => splitQuotes(asked).quotes, [asked]);

  useQuoteMark(answer, quotes);

  const answerActions = useMemo(() => ({ onQuote }), [onQuote]);

  const touch = useMediaQuery('(pointer: coarse)');

  const { inputRef } = composer;

  useEffect(() => {
    if (!touch) {
      focusAtEnd(inputRef.current);
    }
  }, [inputRef, touch]);

  return (
    <>
      <SelectionMenu chat='side' onQuote={quote} />
      <MessageScroller className='flex-1'>
        <MessageScrollerViewport
          aria-label='Side chat transcript'
          data-chat='side'
          ref={viewport}
        >
          <MessageScrollerContent
            className='px-6 py-6'
            spacerClassName={cn(!running && 'hidden!')}
          >
            <AnswerActions value={answerActions}>
              <Choose value={choose}>
                <AskCard value={card}>
                  <RunHead value={head}>
                    <Transcript
                      extras={(row) => ({
                        hop: row === latest ? hop : undefined,
                        latest:
                          row.kind === 'user'
                            ? row === rows.at(-1)?.row
                            : row === latest && !busy,
                        plan: ownsPlan(row, plan?.callId)
                          ? shownPlan
                          : undefined,
                        slip: row === failedReply && slip,
                      })}
                      id={id}
                      item={({ row }) => ({
                        eager: true,
                        scrollAnchor: row === anchor && !loading,
                      })}
                      mark={mark}
                      model={model}
                      onRetry={onRetry}
                      transcript={transcript}
                    >
                      {view === undefined && <LoadingMessages />}
                      <QueuedMessages
                        id={id}
                        inbox={inboxState(view)}
                        onSend={onRetry}
                        speakerOf={speakerOf}
                        stalled={stalled}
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
      <div className='relative px-4 pb-safe-4'>
        {dock}
        <Composer
          {...composer}
          commandContext={commandContext}
          model={model}
          onModelChange={view ? composer.onModelChange : undefined}
          running={running}
        />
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

  const { data } = useConversationSummary(id);

  const renamed = Boolean(data?.title) && data?.title !== listed;

  useEffect(() => {
    if (renamed) {
      void refreshSummary(queryClient, chat);
    }
  }, [chat, queryClient, renamed]);

  if (data === null) {
    return <Unavailable subject='chat' />;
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
