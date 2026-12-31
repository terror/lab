import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { Conversation, ConversationId } from '@earendil-works/pi-durable';
import { PlanDoc, editPlan } from '@lab/harness';
import { assertNever } from '@lab/protocol/assert';
import type { PlanStep } from '@lab/protocol/plan';
import { HTTPException } from 'hono/http-exception';

import { harness } from '../core/harness';

export function readPlan(id: ConversationId) {
  return harness().snapshot(PlanDoc, id, BACKGROUND_CONTEXT);
}

export function planStep(steps: readonly { status: string; text: string }[]) {
  const at = steps.findIndex(({ status }) => status !== 'done');

  const step = steps[at];

  return step ? { count: steps.length, index: at + 1, label: step.text } : null;
}

export async function watchPlan(conversation: Conversation) {
  await conversation.commit(async (tx) => {
    await tx.doc(PlanDoc, conversation.id);
  }, BACKGROUND_CONTEXT);

  return harness().watchDoc(PlanDoc, conversation.id, BACKGROUND_CONTEXT);
}

export async function changePlan(
  conversation: Conversation,
  change: { base: PlanStep[]; steps: PlanStep[] }
) {
  const result = await conversation.commit(
    (tx) => editPlan(tx, conversation.id, change),
    BACKGROUND_CONTEXT
  );

  switch (result) {
    case 'missing':
      throw new HTTPException(404, { message: 'Plan not found' });
    case 'saved':
      return;
    case 'stale':
      throw new HTTPException(409, {
        message: 'The plan just changed. Try again.',
      });
    default:
      assertNever(result);
  }
}
