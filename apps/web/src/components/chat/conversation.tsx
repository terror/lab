import { AskCard } from '@/components/asks/needs-you';
import { useAppPane } from '@/components/chat/app-pane';
import { replyText } from '@/components/chat/assistant-message';
import { ChatHeader } from '@/components/chat/chat-header';
import { type Arrival, FindBar, useFind } from '@/components/chat/find';
import { RunHead } from '@/components/chat/run';
import { useRunDock } from '@/components/chat/run-dock';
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
  useMessageScroller,
} from '@/components/ui/message-scroller';
import { useChatComposer } from '@/lib/chat/chat-composer';
import { Choose } from '@/lib/chat/choose';
import { withQuotes } from '@/lib/chat/quotes';
import { ReadOnly } from '@/lib/chat/read-only';
import { useSlip } from '@/lib/chat/run-failure';
import { steps } from '@/lib/chat/spans';
import { ownsPlan, queuedMessages, versionRows } from '@/lib/chat/transcript';
import { refreshAgentWrites } from '@/lib/data/agent-writes';
import { type Fork, useBranch } from '@/lib/data/branches';
import { focusNewChat } from '@/lib/data/capabilities';
import {
  cancelSubmission,
  readConversation,
  retryChat,
  useAnswer,
} from '@/lib/data/chat-requests';
import { useConversation } from '@/lib/data/conversation-stream';
import {
  refreshChatLists,
  useConversationSummary,
} from '@/lib/data/conversations';
import { settleDraft } from '@/lib/data/drafts';
import { useNote } from '@/lib/data/hints';
import {
  type ModelChoice,
  setConversationModel,
  usePreferredModel,
} from '@/lib/data/models';
import { useArrivals } from '@/lib/feel/glide';
import { useMoment } from '@/lib/feel/moment';
import { focusAtEnd } from '@/lib/focus';
import { useMediaQuery } from '@/lib/media';
import { cn } from '@/lib/utils';
import { assertNever } from '@lab/server/assert';
import { ANSWER_LENGTH } from '@lab/server/lengths';
import { agentState, inboxState } from '@lab/server/schemas';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from '@tanstack/react-router';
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

const noForks: Fork[] = [];

const ignore = () => undefined;

function useConversationComposer(
  id: number,
  question: string | undefined,
  onSend: () => void
) {
  const { scrollToEnd } = useMessageScroller();
  const { composer, send } = useChatComposer(id);
  const { attachments, inputRef, onQuotesChange, quotes, submitting } =
    composer;

  const answer = useAnswer(id, question ?? '');

  const write = useLocation({ select: ({ state }) => state.write });

  useEffect(() => {
    if (write !== undefined) {
      focusAtEnd(inputRef.current);
    }
  }, [inputRef, write]);

  const [, setPreferredModel] = usePreferredModel();

  const changeModel = useMutation({
    mutationFn: (model: ModelChoice) => setConversationModel(id, model),
    onSuccess: (_, model) => setPreferredModel(model),
    scope: { id: `composer:${id}` },
  });

  const submit = (content: string, steer: boolean) => {
    onSend();
    scrollToEnd({ behavior: 'smooth' });
    send({ attachments, content, quotes, steer });
  };

  const reply = async (content: string) => {
    onSend();
    scrollToEnd({ behavior: 'smooth' });

    try {
      await answer.mutateAsync(withQuotes(quotes, content));
    } catch {
      return;
    }

    settleDraft(id, content);

    onQuotesChange((current) =>
      current.filter((quote) => !quotes.includes(quote))
    );
  };

  const answering =
    question !== undefined &&
    attachments.length === 0 &&
    withQuotes(quotes, composer.draft.trim()).length <= ANSWER_LENGTH;

  const choose = useCallback(
    (content: string) => {
      onSend();
      scrollToEnd({ behavior: 'smooth' });
      send({ attachments: [], content, quotes: [], steer: false });
    },
    [onSend, scrollToEnd, send]
  );

  return {
    ...composer,
    answering,
    choose: submitting ? undefined : choose,
    onModelChange: (model: ModelChoice) => changeModel.mutate(model),
    onSteer: (content: string) => submit(content, true),
    onSubmit: (content: string) =>
      answering ? void reply(content) : submit(content, false),
    quote: (text: string) => {
      onQuotesChange((current) => [...current, text]);
      inputRef.current?.focus();
    },
    submitting: submitting || answer.isPending,
  };
}

type RunStage = 'connecting' | 'idle' | 'running';

function useRunEnd(id: number, stage: RunStage) {
  const queryClient = useQueryClient();

  const ran = useRef(false);

  const { mutate: markRead } = useMutation({
    meta: { background: true },
    mutationFn: (_ended: boolean) => readConversation(id),
    onSettled: (_data, _error, ended) =>
      ended ? refreshAgentWrites(queryClient) : refreshChatLists(queryClient),
  });

  useEffect(() => {
    switch (stage) {
      case 'connecting':
        return undefined;
      case 'idle': {
        const ended = ran.current;

        ran.current = false;

        if (!document.hidden) {
          markRead(ended);

          return undefined;
        }

        if (ended) {
          void refreshAgentWrites(queryClient);
        }

        const read = () => {
          if (!document.hidden) {
            document.removeEventListener('visibilitychange', read);
            markRead(false);
          }
        };

        document.addEventListener('visibilitychange', read);

        return () => document.removeEventListener('visibilitychange', read);
      }
      case 'running':
        ran.current = true;

        return undefined;
      default:
        return assertNever(stage);
    }
  }, [markRead, queryClient, stage]);
}

function runStage(ready: boolean, running: boolean): RunStage {
  if (!ready) {
    return 'connecting';
  }

  return running ? 'running' : 'idle';
}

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

  const branch = useBranch(id);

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

  const forks = summary.data?.forks ?? noForks;

  const versions = useMemo(
    () => versionRows(committed, forks, id),
    [committed, forks, id]
  );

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

  const branching = branch.isPending ? ignore : branch.mutate;

  const onBranch = running || summary.data?.shared ? undefined : branching;

  const retried =
    branch.isPending && branch.variables.kind === 'retry'
      ? branch.variables.entryId
      : undefined;

  useRunEnd(id, runStage(view !== undefined, running));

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
