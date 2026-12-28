import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import {
  type ConversationId,
  InboxDoc,
  LiveDoc,
} from '@earendil-works/pi-durable';
import { chatActivity, hasQueued, liveCalls } from '@lab/protocol/activity';

import { harness } from '../core/harness';

export async function running() {
  const { tasks } = await harness().inspect(BACKGROUND_CONTEXT);

  return new Set<ConversationId>(
    tasks
      .filter(({ record }) => !record.background)
      .map(({ record }) => record.conversationId)
  );
}

export async function chatState(id: ConversationId) {
  const [live, inbox] = await Promise.all([
    harness().snapshot(LiveDoc, id, BACKGROUND_CONTEXT),
    harness().snapshot(InboxDoc, id, BACKGROUND_CONTEXT),
  ]);

  return {
    activity: chatActivity(live, inbox),
    calls: liveCalls(live),
    queued: hasQueued(inbox),
  };
}

export async function chatStates(ids: ConversationId[]) {
  const states = await Promise.all(ids.map(chatState));

  return new Map(ids.map((id, index) => [id, states[index]]));
}

export async function waiting(ids: ConversationId[]) {
  const states = await chatStates(ids);

  return new Set(ids.filter((id) => states.get(id)?.activity === 'asking'));
}
