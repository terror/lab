import { AskCard } from '@/components/asks/needs-you';
import { replyText } from '@/components/chat/assistant-message';
import { ChatHeader } from '@/components/chat/chat-header';
import { Dock, RunHead } from '@/components/chat/run';
import { asks, cheerOf } from '@/components/chat/run-facts';
import { SelectionMenu } from '@/components/chat/selection-menu';
import {
  SubagentPane,
  SubagentSplit,
  lanesOf,
} from '@/components/chat/subagent-pane';
import { SubagentThread } from '@/components/chat/subagent-thread';
import { Transcript, useTranscript } from '@/components/chat/transcript';
import { QueuedMessage } from '@/components/chat/user-message';
import { Composer } from '@/components/composer/composer';
import { ComposerDock } from '@/components/composer/composer-dock';
import { LoadError } from '@/components/shared/load-error';
import { Unavailable } from '@/components/shared/unavailable';
import { ToolHistory } from '@/components/tools';
import { OpenSubagent } from '@/components/tools/delegate';
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerProvider,
  MessageScrollerViewport,
  useMessageScroller,
} from '@/components/ui/message-scroller';
import { Choose } from '@/lib/chat/choose';
import { splitQuotes, withQuotes } from '@/lib/chat/quotes';
import { ReadOnly } from '@/lib/chat/read-only';
import { useSlip } from '@/lib/chat/run-failure';
import { steps } from '@/lib/chat/spans';
import { ownsPlan, queuedMessages, versionRows } from '@/lib/chat/transcript';
import { refreshAgentWrites } from '@/lib/data/agent-writes';
import { type Attachment } from '@/lib/data/attachments';
import { useConversation } from '@/lib/data/conversation-stream';
import {
  abortConversation,
  cancelSubmission,
  conversationsQueryKey,
  type Fork,
  readConversation,
  refreshChatLists,
  retryChat,
  sendMessage,
  settleDraft,
  useBranch,
  useConversationSummary,
  useDraft,
} from '@/lib/data/conversations';
import { useNote } from '@/lib/data/hints';
import {
  type ModelChoice,
  setConversationModel,
  usePreferredModel,
} from '@/lib/data/models';
import { useArrivals } from '@/lib/feel/glide';
import { useMoment } from '@/lib/feel/moment';
import { useInView } from '@/lib/in-view';
import { cn } from '@/lib/utils';
import { type AgentState, type InboxState } from '@earendil-works/pi-durable';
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
  id,
  onAgent,
}: {
  agent?: number;
  id: number;
  onAgent?: (agent: number | undefined) => void;
}) {
  const summary = useConversationSummary(id);

  const running = summary.data?.running === true;

  const [ran, setRan] = useState(running);

  if (running && !ran) {
    setRan(true);
  }

  if (summary.isLoadingError) {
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
        header={<ChatHeader id={id} />}
        id={id}
        onSubagent={onAgent}
        subagent={agent}
      />
    </MessageScrollerProvider>
  );
}

const EAGER_ROWS = 6;

const noForks: Fork[] = [];

const ignore = () => undefined;

type Queued = ReturnType<typeof queuedMessages>;

function useChatComposer(id: number, queued: Queued) {
  const { scrollToEnd } = useMessageScroller();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useDraft(id);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [quotes, setQuotes] = useState<string[]>([]);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const send = useMutation({
    meta: { inlineError: true },
    mutationFn: ({
      content,
      quoted,
      sent,
      steer,
    }: {
      content: string;
      quoted: string[];
      sent: Attachment[];
      steer: boolean;
    }) => sendMessage(id, withQuotes(quoted, content), sent, steer),
    onSuccess: (_, { content, quoted, sent }) => {
      settleDraft(id, content);

      setQuotes((current) =>
        current.filter((quote) => !quoted.includes(quote))
      );

      setAttachments((current) =>
        current.filter((attachment) => !sent.includes(attachment))
      );

      void queryClient.invalidateQueries({ queryKey: conversationsQueryKey });
    },
  });

  const abort = useMutation({
    mutationFn: (_withdrawn: Queued) => abortConversation(id),
    onSuccess: (_, withdrawn) => {
      if (withdrawn.length === 0) {
        return;
      }

      const messages = withdrawn.map(({ bubble }) => splitQuotes(bubble.text));

      setQuotes((current) => [
        ...messages.flatMap((message) => message.quotes),
        ...current,
      ]);

      setDraft(
        [...messages.map(({ text }) => text), draft.trim()]
          .filter(Boolean)
          .join('\n\n')
      );

      setAttachments((current) => [
        ...withdrawn.flatMap((message) => message.attachments),
        ...current,
      ]);
    },
  });

  const [, setPreferredModel] = usePreferredModel();

  const changeModel = useMutation({
    mutationFn: (model: ModelChoice) => setConversationModel(id, model),
    onSuccess: (_, model) => setPreferredModel(model),
  });

  const { mutate: sendDraft } = send;

  const submit = (content: string, steer: boolean) => {
    scrollToEnd({ behavior: 'smooth' });
    sendDraft({ content, quoted: quotes, sent: attachments, steer });
  };

  const choose = useCallback(
    (content: string) => {
      scrollToEnd({ behavior: 'smooth' });
      sendDraft({ content, quoted: [], sent: [], steer: false });
    },
    [scrollToEnd, sendDraft]
  );

  return {
    attachments,
    choose: send.isPending ? undefined : choose,
    draft,
    error: send.error?.message,
    inputRef,
    onAttachmentsChange: setAttachments,
    onDraftChange: (value: string) => {
      if (send.isError) {
        send.reset();
      }

      setDraft(value);
    },
    onModelChange: (model: ModelChoice) => changeModel.mutate(model),
    onQuotesChange: setQuotes,
    onStop: abort.isPending ? ignore : () => abort.mutate(queued),
    onSteer: (content: string) => submit(content, true),
    onSubmit: (content: string) => submit(content, false),
    quote: (text: string) => {
      setQuotes((current) => [...current, text]);
      inputRef.current?.focus();
    },
    quotes,
    submitting: send.isPending,
  };
}

type RunStage = 'connecting' | 'idle' | 'running';

function useRunEnd(id: number, stage: RunStage) {
  const queryClient = useQueryClient();

  const ran = useRef(false);

  const { mutate: markRead } = useMutation({
    meta: { inlineError: true },
    mutationFn: (_ended: boolean) => readConversation(id),
    onSettled: (_data, _error, ended) =>
      ended ? refreshAgentWrites(queryClient) : refreshChatLists(queryClient),
  });

  useEffect(() => {
    if (stage !== 'idle') {
      ran.current = ran.current || stage === 'running';

      return undefined;
    }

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
  }, [markRead, queryClient, stage]);
}

function runStage(ready: boolean, running: boolean): RunStage {
  if (!ready) {
    return 'connecting';
  }

  return running ? 'running' : 'idle';
}

function ConversationView({
  header,
  id,
  onSubagent,
  subagent,
}: {
  header: ReactNode;
  id: number;
  onSubagent: ((agent: number | undefined) => void) | undefined;
  subagent: number | undefined;
}) {
  const stream = useConversation(id);

  const { plan, view } = stream;

  const viewport = useRef<HTMLDivElement>(null);

  const transcript = useTranscript(stream, viewport);

  const {
    activity,
    backoff,
    busy,
    clock,
    committed,
    failedReply,
    failure,
    history,
    last,
    latest,
    loading,
    progress,
    results,
    rows,
    running,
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

  const inbox = view?.docs['pi.inbox'] as InboxState | undefined;
  const agent = view?.docs['pi.agent'] as AgentState | undefined;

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
      newChat: () => void navigate({ to: '/' }),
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

  const { choose, quote, ...composer } = useChatComposer(id, queued);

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

  const [head, setHead] = useState<HTMLElement | null>(null);

  const seen = useInView(head);

  const [card, setCard] = useState<HTMLElement | null>(null);

  const answerable = useInView(card) && card !== null;

  const reply = last?.kind === 'assistant' ? last : undefined;

  const ledger = useMemo(
    () => (reply ? steps(reply.parts, reply.rounds ?? [], results) : []),
    [reply, results]
  );

  const hop = useMoment(
    failure === undefined ? cheerOf(ledger, reply?.span, results) : undefined,
    { when: !busy }
  );

  const asking = busy && asks(ledger, progress, results);

  const docked = asking ? !answerable : (busy || hop.on) && !seen;

  const opener = useMemo(
    () => onSubagent && { open: onSubagent, shown: subagent },
    [onSubagent, subagent]
  );

  const pane = subagent !== undefined && onSubagent && (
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
        <SubagentSplit onClose={() => onSubagent?.(undefined)} pane={pane}>
          {header}
          {!reader && <SelectionMenu onQuote={quote} />}
          <div className='flex min-h-0 flex-1 flex-col'>
            <MessageScroller className='flex-1'>
              <MessageScrollerViewport aria-label='Transcript' ref={viewport}>
                <MessageScrollerContent
                  className='mx-auto max-w-3xl px-6 py-8'
                  spacerClassName={cn(!running && 'hidden!')}
                >
                  <Choose value={reader ? undefined : choose}>
                    <AskCard value={setCard}>
                      <RunHead value={setHead}>
                        <Transcript
                          extras={(row) => ({
                            hop: row === latest && seen ? hop.mark : undefined,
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
                            eager: index >= rows.length - EAGER_ROWS,
                            scrollAnchor: row === anchor && !loading,
                          })}
                          mark={retry.isPending ? 'recover' : broken}
                          model={chosen}
                          onRetry={reader ? undefined : retrying}
                          transcript={transcript}
                        >
                          {queued.map(({ bubble, submission }) => (
                            <QueuedMessage
                              key={bubble.id}
                              bubble={bubble}
                              onCancel={
                                reader
                                  ? undefined
                                  : () => cancel.mutate(submission)
                              }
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
            <ComposerDock className='relative mx-auto w-full max-w-3xl px-6 pb-6'>
              <ToolHistory value={history}>
                <Dock
                  activity={activity}
                  clock={clock}
                  hop={hop.mark}
                  onJump={() => head?.scrollIntoView({ block: 'center' })}
                  progress={progress}
                  results={results}
                  retry={backoff}
                  shown={docked}
                  span={reply?.span}
                  steps={ledger}
                  working={busy}
                  writing={
                    reply?.streaming === true &&
                    reply.parts.at(-1)?.type === 'text'
                  }
                />
              </ToolHistory>
              {reader ? (
                <p className='py-3 text-center text-sm text-muted-foreground'>
                  {summary.data?.shared?.owner?.name ?? 'Someone else'} started
                  this chat, so only they can write in it.
                </p>
              ) : (
                <Composer
                  {...composer}
                  commandContext={commandContext}
                  disabled={view === undefined}
                  model={chosen}
                  running={running}
                  tips
                />
              )}
            </ComposerDock>
          </div>
        </SubagentSplit>
      </OpenSubagent>
    </ReadOnly>
  );
}
