import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import {
  AgentDoc,
  type Conversation,
  type ConversationId,
} from '@earendil-works/pi-durable';

import { harness } from '../core/harness';
import {
  defaultLevel,
  defaultModel,
  modelChange,
  requireDefaultModel,
  usableModel,
} from '../models/models';

async function keptModel(id: ConversationId) {
  const agent = await harness().snapshot(AgentDoc, id, BACKGROUND_CONTEXT);

  return (
    agent?.model &&
    usableModel({ id: agent.model.modelId, provider: agent.model.provider })
  );
}

export async function currentAgent(source: Conversation) {
  const agent = await harness().snapshot(
    AgentDoc,
    source.id,
    BACKGROUND_CONTEXT
  );

  return (
    agent?.model && {
      model: agent.model,
      thinkingLevel: agent.thinkingLevel,
    }
  );
}

export async function answeringModel(id: ConversationId) {
  return (await keptModel(id)) ?? (await defaultModel())?.model;
}

export async function replacementModel(id: ConversationId) {
  if (await keptModel(id)) {
    return undefined;
  }

  const { model, thinkingLevel } = await requireDefaultModel();

  return modelChange(model, thinkingLevel ?? defaultLevel(model));
}

export async function settleModel(conversation: Conversation) {
  const change = await replacementModel(conversation.id);

  if (change) {
    await conversation.configure(change, BACKGROUND_CONTEXT);
  }
}
