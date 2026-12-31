import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type {
  Conversation,
  ConversationId,
  TaskId,
} from '@earendil-works/pi-durable';
import { ANSWER_KEY, AnswerSignal, QuestionsDoc } from '@lab/harness';
import type { LiveCall } from '@lab/protocol/activity';
import { DENIED, readApproval, readDetails } from '@lab/protocol/details';
import { HTTPException } from 'hono/http-exception';

import { requireChat } from '../core/records';
import { chatPayer } from '../transcript/payer';
import { checkAnswer } from '../usage/spend';
import { chatState } from './activity';

const STALE_ANSWER = 'This is no longer waiting for an answer.';

export function ask({ callId, details, name }: LiveCall) {
  if (name === 'location_ask') {
    return { callId, kind: 'location' as const };
  }

  const approval = readApproval(details);

  if (approval && approval.decision === undefined) {
    const { action, summary, tool } = approval;

    return { action, callId, kind: 'approval' as const, summary, tool };
  }

  const asked = readDetails('ask_user', details);

  return asked
    ? {
        callId,
        kind: 'question' as const,
        options: asked.options,
        question: asked.question,
      }
    : null;
}

export function wanted(calls: readonly LiveCall[]) {
  const [first, ...rest] = calls.flatMap((call) => ask(call) ?? []);

  if (first?.kind !== 'approval') {
    return first ?? null;
  }

  const others = rest.flatMap((other) =>
    other.kind === 'approval' && other.action === first.action
      ? [{ callId: other.callId, summary: other.summary }]
      : []
  );

  return { ...first, ...(others.length > 0 && { others }) };
}

export async function asksIn(id: ConversationId) {
  const { unanswered } = await chatState(id);

  return unanswered.flatMap((call) => ask(call) ?? []);
}

function settle(
  conversation: Conversation,
  answers: readonly { answer: string; callId: string; taskId?: TaskId }[]
) {
  return conversation.commit(async (tx) => {
    const doc = await tx.doc(QuestionsDoc, conversation.id);

    for (const { answer, callId } of answers) {
      doc.answers[callId] ??= answer;

      if (doc.answers[callId] !== answer) {
        throw new HTTPException(409, { message: STALE_ANSWER });
      }
    }

    await Promise.all(
      answers.flatMap(({ taskId }) =>
        taskId === undefined
          ? []
          : [tx.signal(taskId, AnswerSignal, ANSWER_KEY, {})]
      )
    );
  }, BACKGROUND_CONTEXT);
}

export async function answerAsks(
  user: { id: string; name: string },
  conversation: Conversation,
  given: readonly { answer: string; callId: string }[],
  { ownerId, shared }: { ownerId: string; shared: boolean }
) {
  const { calls } = await chatState(conversation.id);

  const answers = given.map(({ answer, callId }) => {
    const call = calls.find(
      (waiting) => waiting.callId === callId && waiting.status !== 'done'
    );

    if (!call) {
      throw new HTTPException(409, { message: STALE_ANSWER });
    }

    if (readApproval(call.details) === undefined) {
      return { answer: shared ? `${user.name}: ${answer}` : answer, callId };
    }

    if (user.id !== ownerId) {
      throw new HTTPException(403, {
        message: 'Only the person who started this chat can answer this',
      });
    }

    return { answer, callId, taskId: call.taskId };
  });

  if (given.some(({ answer }) => answer !== DENIED)) {
    const payer = await chatPayer(await requireChat(conversation.id));

    if (payer) {
      await checkAnswer(payer);
    }
  }

  await settle(conversation, answers);
}
