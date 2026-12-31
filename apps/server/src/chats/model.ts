import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import {
  AgentDoc,
  type Conversation,
  type ConversationId,
} from '@earendil-works/pi-durable';
import { leavesServer } from '@lab/protocol/local';
import { HTTPException } from 'hono/http-exception';

import { harness } from '../core/harness';
import { workspaceOf } from '../core/workspaces';
import {
  defaultLevel,
  defaultModel,
  modelChange,
  requireDefaultModel,
  usableModel,
} from '../models/models';

async function chatModel(id: ConversationId) {
  const agent = await harness().snapshot(AgentDoc, id, BACKGROUND_CONTEXT);

  if (!agent?.model) {
    return {};
  }

  const { modelId, provider } = agent.model;

  const kept = await usableModel(await workspaceOf(id), {
    id: modelId,
    provider,
  });

  return { kept, provider };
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
      thinkingLevel: agent.thinkingLevel ?? null,
    }
  );
}

export async function answeringModel(id: ConversationId) {
  const { kept, provider } = await chatModel(id);

  if (kept) {
    return kept;
  }

  const chosen = await defaultModel(await workspaceOf(id));

  return chosen && leavesServer(provider, chosen.model.provider)
    ? undefined
    : chosen?.model;
}

export async function replacementModel(id: ConversationId) {
  const { kept, provider } = await chatModel(id);

  if (kept) {
    return undefined;
  }

  const { model, thinkingLevel } = await requireDefaultModel(
    await workspaceOf(id)
  );

  if (leavesServer(provider, model.provider)) {
    throw new HTTPException(409, {
      message:
        'This chat’s local model is no longer available. Choose another model to continue.',
    });
  }

  return modelChange(model, thinkingLevel ?? defaultLevel(model));
}

export async function settleModel(conversation: Conversation) {
  const change = await replacementModel(conversation.id);

  if (change) {
    await conversation.configure(change, BACKGROUND_CONTEXT);
  }
}
