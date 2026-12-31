import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import {
  type Conversation,
  type ConversationId,
  LiveDoc,
} from '@earendil-works/pi-durable';
import { failureEnding } from '@lab/protocol/failure';
import { type RunEnding, messageEnding } from '@lab/protocol/schemas';

import { harness } from '../core/harness';

const deliberate: readonly (RunEnding | undefined)[] = ['aborted', 'reset'];

export async function chatEnding(id: ConversationId) {
  const conversation = await harness().conversation(id, BACKGROUND_CONTEXT);

  if (!conversation) {
    return undefined;
  }

  const [live, { items }] = await Promise.all([
    harness().snapshot(LiveDoc, id, BACKGROUND_CONTEXT),
    conversation.entries({}, 1, undefined, BACKGROUND_CONTEXT),
  ]);

  return live?.runFailure
    ? failureEnding(live.runFailure)
    : messageEnding(items[0]?.model?.at(-1));
}

export async function answeredWell(conversation: Conversation) {
  if (await chatEnding(conversation.id)) {
    return false;
  }

  const { items } = await conversation.entries(
    {},
    1,
    undefined,
    BACKGROUND_CONTEXT
  );

  return items[0]?.model?.at(-1)?.role === 'assistant';
}

export async function chatFailure(id: ConversationId) {
  const ending = await chatEnding(id);

  return deliberate.includes(ending) ? null : (ending ?? null);
}
