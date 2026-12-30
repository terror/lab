import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { Conversation, ConversationId } from '@earendil-works/pi-durable';
import { ANSWER_KEY, AnswerSignal, QuestionsDoc } from '@lab/harness';
import type { LiveCall } from '@lab/protocol/activity';
import { DENIED, readApproval, readDetails } from '@lab/protocol/details';
import { HTTPException } from 'hono/http-exception';

import { requirePayer } from '../transcript/payer';
import { checkSpend } from '../usage/spend';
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

async function awaited(id: ConversationId, callId: string) {
  const { calls } = await chatState(id);

  return calls.find((call) => call.callId === callId && call.status !== 'done');
}

export async function answerAsk(
  user: { id: string; name: string },
  conversation: Conversation,
  { answer: given, callId }: { answer: string; callId: string },
  { ownerId, shared }: { ownerId: string; shared: boolean }
) {
  const call = await awaited(conversation.id, callId);

  if (!call) {
    throw new HTTPException(409, { message: STALE_ANSWER });
  }

  const approval = readApproval(call.details) !== undefined;

  if (approval && user.id !== ownerId) {
    throw new HTTPException(403, {
      message: 'Only the person who started this chat can answer this',
    });
  }

  if (given !== DENIED) {
    await checkSpend(await requirePayer(conversation.id));
  }

  const answer = shared && !approval ? `${user.name}: ${given}` : given;

  const settled = await conversation.commit(async (tx) => {
    const doc = await tx.doc(QuestionsDoc, conversation.id);

    doc.answers[callId] ??= answer;

    if (approval && call.taskId !== undefined) {
      await tx.signal(call.taskId, AnswerSignal, ANSWER_KEY, {});
    }

    return doc.answers[callId];
  }, BACKGROUND_CONTEXT);

  if (settled !== answer) {
    throw new HTTPException(409, { message: STALE_ANSWER });
  }
}
