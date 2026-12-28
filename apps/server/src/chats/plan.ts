import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { Conversation, ConversationId } from '@earendil-works/pi-durable';
import { PlanDoc, editPlan } from '@lab/harness';
import type { PlanStep } from '@lab/protocol/plan';

import { harness } from '../core/harness';
import { found } from '../http/found';

export function readPlan(id: ConversationId) {
  return harness().snapshot(PlanDoc, id, BACKGROUND_CONTEXT);
}

export async function watchPlan(conversation: Conversation) {
  await conversation.commit(async (tx) => {
    await tx.doc(PlanDoc, conversation.id);
  }, BACKGROUND_CONTEXT);

  return harness().watchDoc(PlanDoc, conversation.id, BACKGROUND_CONTEXT);
}

export async function changePlan(
  conversation: Conversation,
  steps: PlanStep[]
) {
  found(
    await conversation.commit(
      (tx) => editPlan(tx, conversation.id, steps),
      BACKGROUND_CONTEXT
    ),
    'Plan not found'
  );
}
