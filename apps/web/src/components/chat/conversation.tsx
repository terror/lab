import { AskCard } from '@/components/asks/needs-you';
import { useAppPane } from '@/components/chat/app-pane';
import { ChatHeader } from '@/components/chat/chat-header';
import { useCommandContext } from '@/components/chat/command-context';
import { useConversationComposer } from '@/components/chat/conversation-composer';
import { type Arrival, FindBar, useFind } from '@/components/chat/find';
import { originNote } from '@/components/chat/origin-note';
import { QueuedMessages } from '@/components/chat/queued-messages';
import { RunHead } from '@/components/chat/run';
import { useRunDock } from '@/components/chat/run-dock';
import { useRunEnd } from '@/components/chat/run-end';
import { questionOf } from '@/components/chat/run-facts';
import { useRunRetry } from '@/components/chat/run-retry';
import { SelectionMenu } from '@/components/chat/selection-menu';
import { useShownPlan } from '@/components/chat/shown-plan';
import { OpenSide } from '@/components/chat/side-chips';
import { useSidePane } from '@/components/chat/side-pane';
import {
  ChatSplit,
  SubagentPane,
  lanesOf,
} from '@/components/chat/subagent-pane';
import { SubagentThread } from '@/components/chat/subagent-thread';
import { LoadingMessages, Transcript } from '@/components/chat/transcript';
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
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from '@/components/ui/message-scroller';
import { Choose } from '@/lib/chat/choose';
import { chosenModel } from '@/lib/chat/chosen-model';
import { ReadOnly } from '@/lib/chat/read-only';
import { ownsPlan, type Row } from '@/lib/chat/rows';
import { steps } from '@/lib/chat/spans';
import { bubbleSpeaker, useOthers, useSpeakers } from '@/lib/chat/speakers';
import { ViewRun } from '@/lib/chat/view-run';
import { useChatComputer } from '@/lib/data/chat-changes';
import { useConversation } from '@/lib/data/conversation-stream';
import { useConversationSummary } from '@/lib/data/conversations';
import { useNote } from '@/lib/data/hints';
import { useArrivals } from '@/lib/feel/glide';
import { useMediaQuery } from '@/lib/media';
import { cn } from '@/lib/utils';
import { agentState, inboxState } from '@lab/protocol/activity';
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

const EAGER_ROWS = 6;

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

  const { plan, view } = stream;

  const viewport = useRef<HTMLDivElement>(null);

  const origin = summary.data?.origin;

  const transcript = useTranscript(
    id,
    stream,
    viewport,
    origin?.kind === 'side' ? (origin.after ?? undefined) : undefined
  );

  const find = useFind({ arrival, id, transcript, viewport });

  const touch = useMediaQuery('(pointer: coarse)');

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

  const { refetch } = summary;

  const { open } = stream.pulse;

  useEffect(() => {
    if (!open) {
      void refetch();
    }
  }, [open, refetch]);

  const reader = summary.data?.owned === false;

  const trace = useRunTrace({ id, owned: summary.data?.owned === true });

  const agent = agentState(view);

  const shared = Boolean(summary.data?.shared);

  const computer = useChatComputer(id, summary.data?.computer ?? 'cloud');

  const speakerOf = useSpeakers(id);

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

  const commandContext = useCommandContext(reader ? undefined : id, committed);

  const anchor = committed.findLast(({ kind }) => kind === 'user');

  const ask = committed.findLast(
    (row) => row.kind === 'user' && row.bubble.asked !== false
  );

  const asker = ask?.kind === 'user' ? !speakerOf(ask.bubble.author) : !reader;

  const arrived = useArrivals(
    rows.map(({ key }) => key),
    view !== undefined
  );

  const chosen = chosenModel(agent);

  const ledger = useMemo(
    () => (reply ? steps(reply.parts, reply.rounds ?? [], results) : []),
    [reply, results]
  );

  const {
    ask: askAbout,
    choose,
    quote,
    ...composer
  } = useConversationComposer(
    id,
    busy ? questionOf(ledger, progress, results) : undefined,
    find.close,
    shared
  );

  const shownPlan = useShownPlan(plan, running && !reader);

  const sideChat = useSidePane({
    id,
    model: chosen,
    onQuote: quote,
    onSide,
    side,
    transcript,
  });

  const idle = composer.draft === '';

  const [planned, setPlanned] = useState(false);

  if (
    !planned &&
    running &&
    (plan?.steps.some(({ status }) => status !== 'done') ?? false)
  ) {
    setPlanned(true);
  }

  useNote('plan', planned && idle);

  useNote(
    'versions',
    !running && idle && [...versions.values()].some(({ index }) => index > 0)
  );

  useRunEnd(id, view !== undefined, running, shared ? anchor?.key : undefined);

  const { mark, onRetry, slip } = useRunRetry(id, running, failure);

  const { card, dock, head, hop } = useRunDock(transcript, ledger);

  const opener = useMemo(
    () => onSubagent && { open: onSubagent, shown: subagent },
    [onSubagent, subagent]
  );

  const { inputRef } = composer;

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
      lanes={lanesOf(subagent, results, progress)}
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
                  <MessageScroller className='flex-1'>
                    <MessageScrollerViewport
                      aria-label='Transcript'
                      data-chat='main'
                      ref={viewport}
                    >
                      <MessageScrollerContent
                        className='mx-auto max-w-3xl px-6 py-8'
                        spacerClassName={cn(!running && 'hidden!')}
                      >
                        <ViewRun value={trace.onView}>
                          <Choose value={choose}>
                            <AskCard value={card}>
                              <RunHead value={head}>
                                <Transcript
                                  extras={(row) => ({
                                    ...voices.get(row),
                                    hop: row === latest ? hop : undefined,
                                    latest:
                                      row.kind === 'user'
                                        ? row === rows.at(-1)?.row
                                        : row === latest && !busy,
                                    onAsk:
                                      row.kind === 'user' &&
                                      row.bubble.asked === false
                                        ? askAbout
                                        : undefined,
                                    onBranch,
                                    onFork,
                                    onSide: sideChat.onSide,
                                    plan: ownsPlan(row, plan?.callId)
                                      ? shownPlan
                                      : undefined,
                                    retrying:
                                      row.kind === 'assistant' &&
                                      row.state === 'saved' &&
                                      row.entryId === retried,
                                    sides: sideChat.placed.get(row),
                                    slip: row === failedReply && slip,
                                    speaker:
                                      row.kind === 'user'
                                        ? bubbleSpeaker(row.bubble, speakerOf)
                                        : undefined,
                                    versions: versions.get(row),
                                  })}
                                  id={id}
                                  item={({ key, row }, index) => ({
                                    className: cn(
                                      voices.get(row)?.place === 'next' &&
                                        '-mt-5',
                                      row === anchor &&
                                        arrived(key) &&
                                        'animate-in duration-base fade-in slide-in-from-bottom-1'
                                    ),
                                    eager:
                                      index >= rows.length - EAGER_ROWS ||
                                      key === find.row,
                                    scrollAnchor: row === anchor && !loading,
                                  })}
                                  mark={mark}
                                  model={chosen}
                                  note={originNote(origin, transcript.keyed)}
                                  onRetry={asker ? onRetry : undefined}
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
                        </ViewRun>
                      </MessageScrollerContent>
                    </MessageScrollerViewport>
                    <MessageScrollerButton
                      className='rounded-full shadow-md ring-1 ring-foreground/10'
                      size='icon'
                    />
                  </MessageScroller>
                  <ComposerDock
                    className='relative mx-auto w-full max-w-3xl px-6 pb-safe-6'
                    place='chat'
                  >
                    {dock}
                    <Composer
                      {...composer}
                      commandContext={commandContext}
                      computer={
                        summary.data?.owned && !shared
                          ? { ...computer, disabled: running }
                          : undefined
                      }
                      model={chosen}
                      onModelChange={
                        view && !reader ? composer.onModelChange : undefined
                      }
                      people={others}
                      running={running}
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
