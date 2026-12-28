import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { type ConversationId, LiveDoc } from '@earendil-works/pi-durable';
import { failureEnding } from '@lab/protocol/failure';
import { type RunEnding, messageEnding } from '@lab/protocol/schemas';

import { harness } from '../core/harness';

const deliberate: readonly (RunEnding | undefined)[] = ['aborted', 'reset'];

export async function chatFailure(id: ConversationId) {
  const conversation = await harness().conversation(id, BACKGROUND_CONTEXT);

  if (!conversation) {
    return null;
  }

  const [live, { items }] = await Promise.all([
    harness().snapshot(LiveDoc, id, BACKGROUND_CONTEXT),
    conversation.entries({}, 1, undefined, BACKGROUND_CONTEXT),
  ]);

  const ending = live?.runFailure
    ? failureEnding(live.runFailure)
    : messageEnding(items[0]?.model?.at(-1));

  return deliberate.includes(ending) ? null : (ending ?? null);
}
