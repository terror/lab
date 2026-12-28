import { AskCard } from '@/components/asks/needs-you';
import { useAppPane } from '@/components/chat/app-pane';
import { replyText } from '@/components/chat/assistant-message';
import { ChatHeader } from '@/components/chat/chat-header';
import { useConversationComposer } from '@/components/chat/conversation-composer';
import { type Arrival, FindBar, useFind } from '@/components/chat/find';
import { RunHead } from '@/components/chat/run';
import { useRunDock } from '@/components/chat/run-dock';
import { useRunEnd } from '@/components/chat/run-end';
import { questionOf } from '@/components/chat/run-facts';
import { SelectionMenu } from '@/components/chat/selection-menu';
import {
  ChatSplit,
  SubagentPane,
  lanesOf,
} from '@/components/chat/subagent-pane';
import { SubagentThread } from '@/components/chat/subagent-thread';
import {
  LoadingMessages,
  Transcript,
  useTranscript,
} from '@/components/chat/transcript';
import { QueuedMessage } from '@/components/chat/user-message';
import { useVersions } from '@/components/chat/versions';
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
import { ReadOnly } from '@/lib/chat/read-only';
import { useSlip } from '@/lib/chat/run-failure';
import { steps } from '@/lib/chat/spans';
import { ownsPlan, queuedMessages } from '@/lib/chat/transcript';
import { focusNewChat } from '@/lib/data/capabilities';
import { cancelSubmission, retryChat } from '@/lib/data/chat-requests';
import { useConversation } from '@/lib/data/conversation-stream';
import {
  refreshChatLists,
  useConversationSummary,
} from '@/lib/data/conversations';
import { useNote } from '@/lib/data/hints';
import { type ModelChoice } from '@/lib/data/models';
import { useArrivals } from '@/lib/feel/glide';
import { useMoment } from '@/lib/feel/moment';
import { useMediaQuery } from '@/lib/media';
import { cn } from '@/lib/utils';
import { agentState, inboxState } from '@lab/server/schemas';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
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
}: {
  agent?: number;
  app?: string;
  arrival?: Arrival;
  id: number;
  onAgent?: (agent: number | undefined) => void;
  onApp?: (app: string | undefined) => void;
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
        onSubagent={onAgent}
        subagent={agent}
      />
    </MessageScrollerProvider>
  );
}

const EAGER_ROWS = 6;

const ignore = () => undefined;

function ConversationView({
  app,
  arrival,
  header,
  id,
  onApp,
  onSubagent,
  subagent,
}: {
  app: string | undefined;
  arrival: Arrival | undefined;
  header: ReactNode;
  id: number;
  onApp: ((app: string | undefined) => void) | undefined;
  onSubagent: ((agent: number | undefined) => void) | undefined;
  subagent: number | undefined;
}) {
  const stream = useConversation(id);

  const { plan, view } = stream;

  const viewport = useRef<HTMLDivElement>(null);

  const transcript = useTranscript(id, stream, viewport);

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

  const queryClient = useQueryClient();

  const summary = useConversationSummary(id);

  const { refetch } = summary;

  const { open } = stream.pulse;

  useEffect(() => {
    if (!open) {
      void refetch();
    }
  }, [open, refetch]);

  const reader = summary.data?.owned === false;

  const retry = useMutation({
    mutationFn: (model?: ModelChoice) => retryChat(id, model),
    onSuccess: () => refreshChatLists(queryClient),
  });

  const cancel = useMutation({
    mutationFn: (submission: number) => cancelSubmission(id, submission),
  });

  const canceling = cancel.isError ? undefined : cancel.variables;

  const inbox = inboxState(view);
  const agent = agentState(view);

  const { onBranch, retried, versions } = useVersions(id, committed, running);

  const navigate = useNavigate();

  const lastReply = useMemo(() => {
    const row = committed.findLast(({ kind }) => kind === 'assistant');

    const text = row?.kind === 'assistant' ? replyText(row.parts) : '';

    return text || undefined;
  }, [committed]);

  const commandContext = useMemo(
    () => ({
      conversationId: id,
      lastReply,
      newChat: () => {
        focusNewChat();
        void navigate({ to: '/' });
      },
    }),
    [id, lastReply, navigate]
  );

  const anchor = committed.findLast(({ kind }) => kind === 'user');

  const arrived = useArrivals(
    rows.map(({ key }) => key),
    view !== undefined
  );

  const chosen = agent?.model && {
    id: agent.model.modelId,
    provider: agent.model.provider,
    thinkingLevel: agent.thinkingLevel,
  };

  const queued = queuedMessages(inbox);

  const ledger = useMemo(
    () => (reply ? steps(reply.parts, reply.rounds ?? [], results) : []),
    [reply, results]
  );

  const { choose, quote, ...composer } = useConversationComposer(
    id,
    busy ? questionOf(ledger, progress, results) : undefined,
    find.close
  );

  const shownPlan = useMemo(
    () =>
      plan && plan.steps.length > 0
        ? { editable: running && !reader, steps: plan.steps }
        : undefined,
    [plan, reader, running]
  );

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

  useRunEnd(id, view !== undefined, running);

  const slipped = useSlip(running, failure);

  const slip = useMoment('run.slip', { when: slipped }).on && slipped;

  const broken = slip ? 'error' : 'broken';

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

  const retrying = retry.isPending
    ? ignore
    : (model?: ModelChoice) => retry.mutate(model);

  return (
    <ReadOnly value={reader}>
      <OpenSubagent value={opener}>
        <ChatSplit
          app={appPane}
          onClose={() => onSubagent?.(undefined)}
          subagent={subagentPane}
        >
          <OpenApp value={appOpener}>
            <ComposerDrop>
              {header}
              {!reader && <SelectionMenu onQuote={quote} />}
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
                    ref={viewport}
                  >
                    <MessageScrollerContent
                      className='mx-auto max-w-3xl px-6 py-8'
                      spacerClassName={cn(!running && 'hidden!')}
                    >
                      <Choose value={reader ? undefined : choose}>
                        <AskCard value={card}>
                          <RunHead value={head}>
                            <Transcript
                              extras={(row) => ({
                                hop: row === latest ? hop : undefined,
                                latest: row === latest && !busy,
                                onBranch,
                                plan: ownsPlan(row, plan?.callId)
                                  ? shownPlan
                                  : undefined,
                                retrying:
                                  row.kind === 'assistant' &&
                                  row.entryId !== undefined &&
                                  row.entryId === retried,
                                slip: row === failedReply && slip,
                                versions: versions.get(row),
                              })}
                              id={id}
                              item={({ key, row }, index) => ({
                                className: cn(
                                  row === anchor &&
                                    arrived(key) &&
                                    'animate-in duration-base fade-in slide-in-from-bottom-1'
                                ),
                                eager:
                                  index >= rows.length - EAGER_ROWS ||
                                  key === find.row,
                                scrollAnchor: row === anchor && !loading,
                              })}
                              mark={retry.isPending ? 'recover' : broken}
                              model={chosen}
                              onRetry={reader ? undefined : retrying}
                              transcript={transcript}
                            >
                              {view === undefined && <LoadingMessages />}
                              {queued.map(({ bubble, submission }, index) => (
                                <QueuedMessage
                                  key={bubble.id}
                                  bubble={bubble}
                                  onCancel={
                                    reader || submission === canceling
                                      ? undefined
                                      : () => cancel.mutate(submission)
                                  }
                                  onSend={
                                    reader || index > 0
                                      ? undefined
                                      : () => retrying()
                                  }
                                  stalled={stalled}
                                />
                              ))}
                            </Transcript>
                          </RunHead>
                        </AskCard>
                      </Choose>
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
                  {reader ? (
                    <p className='py-3 text-center text-sm text-muted-foreground'>
                      {summary.data?.shared?.owner?.name ?? 'Someone else'}{' '}
                      started this chat, so only they can write in it.
                    </p>
                  ) : (
                    <Composer
                      {...composer}
                      commandContext={commandContext}
                      model={chosen}
                      onModelChange={view && composer.onModelChange}
                      running={running}
                      tips
                    />
                  )}
                </ComposerDock>
              </div>
            </ComposerDrop>
          </OpenApp>
        </ChatSplit>
      </OpenSubagent>
    </ReadOnly>
  );
}
