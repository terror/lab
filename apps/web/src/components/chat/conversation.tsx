import { useAppPane } from '@/components/chat/app-pane';
import { ChatHeader } from '@/components/chat/chat-header';
import { type Arrival, FindBar, useFind } from '@/components/chat/find';
import { OPENING_ROWS, useRowsHeldBack } from '@/components/chat/opening-rows';
import { originNote } from '@/components/chat/origin-note';
import { usePaneRoom } from '@/components/chat/pane-room';
import { SelectionMenu } from '@/components/chat/selection-menu';
import { OpenSide } from '@/components/chat/side-chips';
import { useSidePane } from '@/components/chat/side-pane';
import {
  ChatSplit,
  SubagentPane,
  lanesOf,
} from '@/components/chat/subagent-pane';
import { SubagentThread } from '@/components/chat/subagent-thread';
import { ThreadMessages } from '@/components/chat/thread-messages';
import { useThread } from '@/components/chat/thread-state';
import { useTranscript } from '@/components/chat/transcript-state';
import { useVersions } from '@/components/chat/versions';
import { type Voice, voicesOf } from '@/components/chat/voices';
import { useRunTrace } from '@/components/chats/chat-trace';
import { Composer } from '@/components/composer/composer';
import { ComposerDock } from '@/components/composer/composer-dock';
import { ComposerDrop } from '@/components/composer/composer-drop';
import { LoadError } from '@/components/shared/load-error';
import { Unavailable } from '@/components/shared/unavailable';
import { OpenApp } from '@/components/tools/artifact-card';
import { OpenSubagent } from '@/components/tools/delegate';
import { MessageScrollerProvider } from '@/components/ui/message-scroller';
import { ReadOnly } from '@/lib/chat/read-only';
import type { Row } from '@/lib/chat/rows';
import { bubbleSpeaker, useOthers } from '@/lib/chat/speakers';
import { useChatComputer } from '@/lib/data/chat-changes';
import { useConversation } from '@/lib/data/conversation-stream';
import { useConversationSummary } from '@/lib/data/conversations';
import { useArrivals } from '@/lib/feel/glide';
import { useMediaQuery } from '@/lib/media';
import { cn } from '@/lib/utils';
import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

export function Conversation({
  agent,
  app,
  arrival,
  id,
  onAgent,
  onApp,
  onSide,
  side,
}: {
  agent?: number;
  app?: string;
  arrival?: Arrival;
  id: number;
  onAgent?: (agent: number | undefined) => void;
  onApp?: (app: string | undefined) => void;
  onSide?: (side: number | undefined) => void;
  side?: number;
}) {
  const summary = useConversationSummary(id);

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
      <ConversationView
        app={app}
        arrival={arrival}
        header={<ChatHeader id={id} />}
        id={id}
        onApp={onApp}
        onSide={onSide}
        onSubagent={onAgent}
        side={side}
        subagent={agent}
      />
    </MessageScrollerProvider>
  );
}

const panes = {
  side: { description: 'A chat beside this one', title: 'Side chat' },
  subagent: {
    description: 'A read-only view of this subagent’s work',
    title: 'Subagent',
  },
};

const noVoices: ReadonlyMap<Row, Voice> = new Map();

function ConversationView({
  app,
  arrival,
  header,
  id,
  onApp,
  onSide,
  onSubagent,
  side,
  subagent,
}: {
  app: string | undefined;
  arrival: Arrival | undefined;
  header: ReactNode;
  id: number;
  onApp: ((app: string | undefined) => void) | undefined;
  onSide: ((side: number | undefined) => void) | undefined;
  onSubagent: ((agent: number | undefined) => void) | undefined;
  side: number | undefined;
  subagent: number | undefined;
}) {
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
    origin?.kind === 'side' ? (origin.after ?? undefined) : undefined
  );

  const find = useFind({ arrival, id, transcript, viewport });

  const held = useRowsHeldBack(
    transcript.rows.length,
    viewport,
    find.row !== undefined || side !== undefined
  );

  const touch = useMediaQuery('(pointer: coarse)');

  const { committed, rows, running } = transcript;

  const { refetch } = summary;

  const { open } = stream.pulse;

  useEffect(() => {
    if (!open) {
      void refetch();
    }
  }, [open, refetch]);

  const reader = summary.data?.owned === false;

  const trace = useRunTrace({ id, owned: summary.data?.owned === true });

  const shared = Boolean(summary.data?.shared);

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
    (row) => row.kind === 'user' && row.bubble.asked !== false
  );

  const asker = ask?.kind === 'user' ? !speakerOf(ask.bubble.author) : !reader;

  const arrived = useArrivals(
    rows.map(({ key }) => key),
    view !== undefined
  );

  const room = usePaneRoom();

  const sideChat = useSidePane({
    beside: room.beside,
    id,
    model: thread.model,
    onQuote: quote,
    onSide,
    side,
    transcript,
  });

  const { onSide: onStartSide } = sideChat;

  const { onView } = trace;

  const answerActions = useMemo(
    () => ({ onFork, onSide: onStartSide, onViewRun: onView }),
    [onFork, onStartSide, onView]
  );

  const opener = useMemo(
    () => onSubagent && { open: onSubagent, shown: subagent },
    [onSubagent, subagent]
  );

  const { inputRef } = thread.composer;

  const focusComposer = useCallback(() => {
    if (!touch) {
      inputRef.current?.focus();
    }
  }, [inputRef, touch]);

  const { opener: appOpener, pane: appPane } = useAppPane({
    app,
    focusComposer,
    id,
    onApp,
    steps: ledger,
    transcript,
  });

  const subagentPane = subagent !== undefined && onSubagent && (
    <SubagentPane
      agent={subagent}
      lanes={lanesOf(subagent, transcript.results, transcript.progress)}
      onClose={() => onSubagent(undefined)}
      onOpen={onSubagent}
    >
      <SubagentThread key={subagent} agent={subagent} id={id} />
    </SubagentPane>
  );

  return (
    <ReadOnly value={reader}>
      <OpenSubagent value={opener}>
        <ComposerDrop>
          <ChatSplit
            {...(subagentPane ? panes.subagent : panes.side)}
            app={appPane}
            onClose={
              subagentPane ? () => onSubagent(undefined) : sideChat.close
            }
            pane={subagentPane || sideChat.pane}
            room={room}
          >
            <OpenSide value={sideChat.opener}>
              <OpenApp value={appOpener}>
                {header}
                <SelectionMenu onQuote={quote} sideOf={sideChat.sideOf} />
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
                        row.kind === 'user' && row.bubble.asked === false
                          ? thread.ask
                          : undefined,
                      onBranch,
                      retrying:
                        row.kind === 'assistant' &&
                        row.state === 'saved' &&
                        row.entryId === retried,
                      sides: sideChat.placed.get(row),
                      speaker:
                        row.kind === 'user'
                          ? bubbleSpeaker(row.bubble, speakerOf)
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
                    })}
                    held={held}
                    label='Transcript'
                    note={originNote(origin, transcript.keyed)}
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
                      computer={
                        summary.data?.owned && !shared
                          ? { ...computer, disabled: running }
                          : undefined
                      }
                      people={others}
                      shared={shared}
                      tips={!shared}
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
