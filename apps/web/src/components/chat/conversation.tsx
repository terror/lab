import { useAppPane } from '@/components/chat/app-pane';
import { ChatHeader } from '@/components/chat/chat-header';
import { ChatSplit } from '@/components/chat/chat-split';
import { type Arrival, FindBar, useFind } from '@/components/chat/find';
import {
  OPENING_ROWS,
  useOpenAtTaskAnswer,
  useRowsHeldBack,
} from '@/components/chat/opening-rows';
import { originNote } from '@/components/chat/origin-note';
import { usePaneRoom } from '@/components/chat/pane-room';
import { SelectionMenu } from '@/components/chat/selection-menu';
import { answerEnd } from '@/components/chat/shown-rows';
import { OpenSide } from '@/components/chat/side-chips';
import { useSidePane } from '@/components/chat/side-pane';
import { subagentPane } from '@/components/chat/subagent-pane';
import { TemporaryNote } from '@/components/chat/temporary-note';
import { ThreadMessages } from '@/components/chat/thread-messages';
import { useThread } from '@/components/chat/thread-state';
import { useTranscript } from '@/components/chat/transcript-state';
import { useVersions } from '@/components/chat/versions';
import { type Voice, voicesOf } from '@/components/chat/voices';
import { useTrace } from '@/components/chats/chat-trace';
import { Composer } from '@/components/composer/composer';
import { ComposerDock } from '@/components/composer/composer-dock';
import { ComposerDrop } from '@/components/composer/composer-drop';
import { LoadError } from '@/components/shared/load-error';
import { Unavailable } from '@/components/shared/unavailable';
import { OpenApp } from '@/components/tools/artifact-card';
import { OpenSubagent } from '@/components/tools/delegate';
import { MessageScrollerProvider } from '@/components/ui/message-scroller';
import { rowElement } from '@/lib/chat/found-text';
import { ReadOnly } from '@/lib/chat/read-only';
import type { Row } from '@/lib/chat/rows';
import { senderSpeaker, useOthers } from '@/lib/chat/speakers';
import { startEdit } from '@/lib/data/branches';
import { useChatComputer } from '@/lib/data/chat-changes';
import { useConversation } from '@/lib/data/conversation-stream';
import { useConversationSummary } from '@/lib/data/conversations';
import { keepDraftInMemory } from '@/lib/data/drafts';
import { useArrivals } from '@/lib/feel/glide';
import { focusAtEnd } from '@/lib/focus';
import { useTouch } from '@/lib/media';
import { cn } from '@/lib/utils';
import { wantsAnswer } from '@lab/protocol/messages';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

type ConversationProps = {
  agent?: number;
  app?: string;
  arrival?: Arrival;
  id: number;
  onAgent: (agent: number | undefined) => void;
  onApp: (app: string | undefined) => void;
  onSide: (side: number | undefined) => void;
  side?: number;
};

export function Conversation(props: ConversationProps) {
  const summary = useConversationSummary(props.id);

  const running = summary.data?.running === true;

  const [ran, setRan] = useState(running);

  if (running && !ran) {
    setRan(true);
  }

  if (summary.data === undefined && summary.errorUpdateCount > 0) {
    return (
      <div className='flex flex-1 items-center justify-center px-6'>
        <LoadError onRetry={() => summary.refetch()} subject='this chat' />
      </div>
    );
  }

  if (summary.data === null) {
    return <Unavailable subject='chat' />;
  }

  return (
    <MessageScrollerProvider autoScroll={!ran}>
      <ConversationView {...props} />
    </MessageScrollerProvider>
  );
}

const noVoices: ReadonlyMap<Row, Voice> = new Map();

function ConversationView({
  agent,
  app,
  arrival,
  id,
  onAgent,
  onApp,
  onSide,
  side,
}: ConversationProps) {
  const summary = useConversationSummary(id);

  const followed = useConversation(id);

  const unplaced =
    summary.isPending &&
    followed.view?.items.some(
      (item) => item.kind === 'entry' && item.entry.conversationId !== id
    );

  const stream = unplaced ? { ...followed, view: undefined } : followed;

  const { view } = stream;

  const viewport = useRef<HTMLDivElement>(null);

  const origin = summary.data?.origin;

  const transcript = useTranscript(
    id,
    stream,
    viewport,
    origin?.kind === 'side' ? origin.after : undefined
  );

  const find = useFind({ arrival, id, transcript, viewport });

  const openedUnder = useOpenAtTaskAnswer(
    transcript.rows,
    arrival !== undefined
  );

  const held = useRowsHeldBack(
    transcript.rows.length,
    viewport,
    find.row !== undefined || side !== undefined
  );

  const touch = useTouch();

  const { committed, latest, rows, running } = transcript;

  const { refetch } = summary;

  const { open } = stream.pulse;

  useEffect(() => {
    if (!open) {
      void refetch();
    }
  }, [open, refetch]);

  const reader = summary.data?.owned === false;

  const trace = useTrace({ id, owned: summary.data?.owned === true });

  const shared = Boolean(summary.data?.shared);

  const temporary = summary.data?.temporary === true;

  useEffect(() => {
    if (temporary) {
      keepDraftInMemory(id);
    }
  }, [id, temporary]);

  const computer = useChatComputer(id, summary.data?.computer ?? 'cloud');

  const thread = useThread({
    id,
    onSend: find.close,
    reader,
    shared,
    stream,
    transcript,
  });

  const { anchor, ledger, quote, speakerOf } = thread;

  const others = useOthers(id);

  const voices = useMemo(
    () =>
      shared
        ? voicesOf(
            rows.map(({ row }) => row),
            speakerOf
          )
        : noVoices,
    [rows, shared, speakerOf]
  );

  const { onBranch, onFork, retried, versions } = useVersions(
    id,
    committed,
    running
  );

  const ask = committed.findLast(
    (row) => row.kind === 'user' && wantsAnswer(row.bubble.sender)
  );

  const asker = ask?.kind === 'user' ? !speakerOf(ask.bubble.sender) : !reader;

  const arrived = useArrivals(
    rows.map(({ key }) => key),
    view !== undefined
  );

  const own =
    onBranch &&
    transcript.keyed.findLast(
      ({ row }) => row.kind === 'user' && row.bubble.sender.kind === 'owner'
    );

  const onEditLast = () => {
    if (own?.row.kind !== 'user' || !viewport.current) {
      return;
    }

    const { bubble, entryId } = own.row;

    flushSync(() => startEdit(id, entryId, bubble.text));

    focusAtEnd(
      rowElement(viewport.current, own.key)?.querySelector('textarea') ?? null
    );
  };

  const room = usePaneRoom();

  const sidePane = useSidePane({
    app,
    beside: room.beside,
    id,
    model: thread.model,
    onQuote: quote,
    onSide,
    side,
    transcript,
  });

  const { onSide: onStartSide } = sidePane;

  const sideChat =
    onStartSide && latest ? () => onStartSide(answerEnd(latest)) : undefined;

  const { onView } = trace;

  const { inputRef } = thread.composer;

  const focusComposer = useCallback(() => {
    if (!touch) {
      inputRef.current?.focus();
    }
  }, [inputRef, touch]);

  const answerActions = useMemo(
    () => ({
      focusComposer,
      onFork,
      onSide: onStartSide,
      onViewRun: onView,
    }),
    [focusComposer, onFork, onStartSide, onView]
  );

  const opener = useMemo(
    () => ({ open: onAgent, shown: agent }),
    [agent, onAgent]
  );

  const { opener: appOpener, pane: appPane } = useAppPane({
    app,
    focusComposer,
    id,
    onApp,
    steps: ledger,
    transcript,
  });

  const pane =
    subagentPane({ agent, id, onAgent, transcript }) ?? sidePane.pane;

  return (
    <ReadOnly value={reader}>
      <OpenSubagent value={opener}>
        <ComposerDrop>
          <ChatSplit app={appPane} pane={pane} room={room}>
            <OpenSide value={sidePane.opener}>
              <OpenApp value={appOpener}>
                <ChatHeader id={id} />
                <SelectionMenu onQuote={quote} sideOf={sidePane.sideOf} />
                <div className='relative flex min-h-0 flex-1 flex-col'>
                  {find.open && (
                    <FindBar
                      find={find}
                      onClose={() => {
                        find.close();
                        focusComposer();
                      }}
                    />
                  )}
                  <ThreadMessages
                    actions={answerActions}
                    chat='main'
                    className='mx-auto max-w-3xl px-6 py-8'
                    extras={(row) => ({
                      ...voices.get(row),
                      onAsk:
                        row.kind === 'user' && !wantsAnswer(row.bubble.sender)
                          ? thread.ask
                          : undefined,
                      onBranch,
                      retrying:
                        row.kind === 'assistant' &&
                        row.state === 'saved' &&
                        row.entryId === retried,
                      sides: sidePane.placed.get(row),
                      speaker:
                        row.kind === 'user'
                          ? senderSpeaker(row.bubble.sender, speakerOf)
                          : undefined,
                      versions: versions.get(row),
                    })}
                    item={({ key, row }, index) => ({
                      className: cn(
                        voices.get(row)?.place === 'next' && '-mt-5',
                        row === anchor &&
                          arrived(key) &&
                          'animate-in duration-base fade-in slide-in-from-bottom-1'
                      ),
                      eager:
                        index >= rows.length - OPENING_ROWS || key === find.row,
                      ...(key === openedUnder && { scrollAnchor: false }),
                    })}
                    held={held}
                    label='Transcript'
                    note={
                      temporary
                        ? { content: <TemporaryNote /> }
                        : originNote(origin, transcript.keyed)
                    }
                    onRetry={asker ? thread.onRetry : undefined}
                    thread={thread}
                    viewport={viewport}
                  />
                  <ComposerDock
                    className='relative mx-auto w-full max-w-3xl px-6 pb-safe-6'
                    place='chat'
                  >
                    {thread.dock}
                    <Composer
                      {...thread.composer}
                      commandContext={{
                        ...thread.composer.commandContext,
                        sideChat,
                      }}
                      computer={
                        summary.data?.owned && !shared && !temporary
                          ? { ...computer, disabled: running }
                          : undefined
                      }
                      onEditLast={own && onEditLast}
                      onSkillChange={
                        temporary ? undefined : thread.composer.onSkillChange
                      }
                      people={shared ? others : undefined}
                      starters={!shared && !temporary}
                      tips={!shared && !temporary}
                    />
                  </ComposerDock>
                </div>
              </OpenApp>
            </OpenSide>
          </ChatSplit>
        </ComposerDrop>
        {trace.sheet}
      </OpenSubagent>
    </ReadOnly>
  );
}
