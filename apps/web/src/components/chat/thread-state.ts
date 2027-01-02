import { chosenModel } from '@/components/chat/chosen-model';
import { useCommandContext } from '@/components/chat/command-context';
import { useConversationComposer } from '@/components/chat/conversation-composer';
import { useRunDock } from '@/components/chat/run-dock';
import { useRunEnd } from '@/components/chat/run-end';
import { askOf, callsOf } from '@/components/chat/run-facts';
import { useRunRetry } from '@/components/chat/run-retry';
import { useShownPlan } from '@/components/chat/shown-plan';
import { taskAnswers } from '@/components/chat/shown-rows';
import { steps } from '@/components/chat/spans';
import type { useTranscript } from '@/components/chat/transcript-state';
import { ownsPlan, type Row } from '@/lib/chat/rows';
import { useSpeakers } from '@/lib/chat/speakers';
import type { useConversation } from '@/lib/data/conversation-stream';
import { agentState, inboxState } from '@lab/protocol/activity';
import { useMemo } from 'react';

const ignore = () => undefined;

export function useThread({
  id,
  onSend = ignore,
  reader = false,
  shared = false,
  stream: { plan, view },
  transcript,
}: {
  id: number;
  onSend?: () => void;
  reader?: boolean;
  shared?: boolean;
  stream: ReturnType<typeof useConversation>;
  transcript: ReturnType<typeof useTranscript>;
}) {
  const {
    committed,
    failedReply,
    failure,
    latest,
    live,
    progress,
    reply,
    results,
    rows,
    running,
  } = transcript;

  const speakerOf = useSpeakers(id);

  const commandContext = useCommandContext(reader ? undefined : id, committed);

  const model = chosenModel(agentState(view));

  const ledger = useMemo(
    () => (reply ? steps(reply.parts, reply.rounds ?? [], results) : []),
    [reply, results]
  );

  const waiting = live && askOf(callsOf(ledger), progress, results);

  const { ask, choose, markPicture, quote, ...composer } =
    useConversationComposer(
      id,
      waiting?.kind === 'question' ? waiting.call.id : undefined,
      onSend,
      shared
    );

  const shownPlan = useShownPlan(plan, running && !reader);

  const tasks = useMemo(() => taskAnswers(rows), [rows]);

  const anchor = committed.findLast(({ kind }) => kind === 'user');

  useRunEnd(id, view !== undefined, running, shared ? anchor?.key : undefined);

  const { mark, onRetry, slip } = useRunRetry(id, running, failure);

  const { card, dock, head, hop } = useRunDock(
    transcript,
    ledger,
    waiting !== undefined
  );

  return {
    anchor,
    ask,
    card,
    choose,
    composer: {
      ...composer,
      commandContext,
      model,
      onModelChange: view && !reader ? composer.onModelChange : undefined,
      running,
    },
    dock,
    extras: (row: Row) => ({
      hop: row === latest ? hop : undefined,
      latest:
        row.kind === 'user'
          ? row === rows.at(-1)?.row
          : row === latest && !live,
      plan: ownsPlan(row, plan?.callId) ? shownPlan : undefined,
      slip: row === failedReply && slip,
      task: tasks.has(row),
    }),
    head,
    id,
    inbox: inboxState(view),
    ledger,
    mark,
    model,
    onRetry,
    opened: view !== undefined,
    markPicture,
    quote,
    speakerOf,
    transcript,
  };
}
