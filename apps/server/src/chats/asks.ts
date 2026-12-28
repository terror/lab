import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { Conversation, ConversationId } from '@earendil-works/pi-durable';
import { QuestionsDoc } from '@lab/harness';
import type { LiveCall } from '@lab/protocol/activity';
import { DENIED, readApproval, readDetails } from '@lab/protocol/details';
import { HTTPException } from 'hono/http-exception';

import { checkSpend } from '../usage/spend';
import { chatState } from './activity';

const STALE_ANSWER = 'This is no longer waiting for an answer.';

export function ask({ callId, details }: LiveCall) {
  const approval = readApproval(details);

  if (approval && approval.decision === undefined) {
    const { action, summary } = approval;

    return { action, callId, kind: 'approval' as const, summary };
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

  return calls.some((call) => call.callId === callId && call.status !== 'done');
}

export async function answerAsk(
  userId: string,
  conversation: Conversation,
  { answer, callId }: { answer: string; callId: string }
) {
  if (!(await awaited(conversation.id, callId))) {
    throw new HTTPException(409, { message: STALE_ANSWER });
  }

  if (answer !== DENIED) {
    await checkSpend(userId);
  }

  const settled = await conversation.commit(async (tx) => {
    const doc = await tx.doc(QuestionsDoc, conversation.id);

    doc.answers[callId] ??= answer;

    return doc.answers[callId];
  }, BACKGROUND_CONTEXT);

  if (settled !== answer) {
    throw new HTTPException(409, { message: STALE_ANSWER });
  }
}
