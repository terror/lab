import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import {
  AgentDoc,
  type Conversation,
  type ConversationId,
} from '@earendil-works/pi-durable';
import { leavesServer } from '@lab/protocol/local';
import type { modelSchema } from '@lab/protocol/schemas';
import { HTTPException } from 'hono/http-exception';
import type { z } from 'zod';

import { harness } from '../core/harness';
import { plainName } from '../models/maker';
import {
  canThink,
  checkLevel,
  defaultLevel,
  defaultModel,
  findModel,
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

  return { kept: await usableModel({ id: modelId, provider }), provider };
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

  const chosen = await defaultModel();

  return chosen && leavesServer(provider, chosen.model.provider)
    ? undefined
    : chosen?.model;
}

export async function replacementModel(id: ConversationId) {
  const { kept, provider } = await chatModel(id);

  if (kept) {
    return undefined;
  }

  const { model, thinkingLevel } = await requireDefaultModel();

  if (leavesServer(provider, model.provider)) {
    throw new HTTPException(409, {
      message:
        'This chat’s local model is no longer available. Choose another model to continue.',
    });
  }

  return modelChange(model, thinkingLevel ?? defaultLevel(model));
}

type Choice = z.infer<typeof modelSchema>;

export async function changeModel(
  conversation: Conversation,
  {
    model: key,
    thinkingLevel,
  }: {
    model?: Pick<Choice, 'id' | 'provider'>;
    thinkingLevel?: Choice['thinkingLevel'];
  }
) {
  const model = key
    ? await findModel(key)
    : (await chatModel(conversation.id)).kept;

  if (!model) {
    throw new HTTPException(409, {
      message:
        'This chat’s model isn’t available any more. Choose another one.',
    });
  }

  if (thinkingLevel) {
    checkLevel(model, thinkingLevel);
  }

  const before = (await currentAgent(conversation))?.thinkingLevel;

  const level =
    thinkingLevel ?? (before && canThink(model, before) ? before : undefined);

  const change = modelChange(model, level);

  // Someone may be choosing a model at the same time, so choosing only a level
  // leaves the model out.
  await conversation.configure(
    key ? change : { thinkingLevel: change.thinkingLevel },
    BACKGROUND_CONTEXT
  );

  return { level: change.thinkingLevel, model: plainName(model.name) };
}

export async function settleModel(conversation: Conversation) {
  const change = await replacementModel(conversation.id);

  if (change) {
    await conversation.configure(change, BACKGROUND_CONTEXT);
  }
}
