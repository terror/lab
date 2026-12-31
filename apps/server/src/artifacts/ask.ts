import type { ConversationId } from '@earendil-works/pi-durable';
import { completeHelper, helperModels, templates } from '@lab/harness';
import { HTTPException } from 'hono/http-exception';

import { answeringModel } from '../chats/model';
import { modelsFor } from '../models/models';
import { recordHelperUsage } from '../usage/helpers';

export const ASK_PROMPT_LENGTH = 10_000;

const ASK_TOKENS = 2_000;

export async function askModel(
  userId: string,
  conversationId: ConversationId,
  prompt: string,
  signal: AbortSignal
) {
  const model = await answeringModel(conversationId);

  const models = await modelsFor(conversationId);

  const answer = await completeHelper(
    models,
    helperModels(
      models,
      model && { modelId: model.id, provider: model.provider }
    ),
    {
      conversationId,
      input: prompt,
      maxTokens: ASK_TOKENS,
      onUsage: (message) =>
        recordHelperUsage(conversationId, 'artifact', message, userId),
      prompt: templates.ask,
      signal,
    }
  );

  if (!answer) {
    throw new HTTPException(400, {
      message: 'Add a provider in settings to start chatting',
    });
  }

  if (answer.message.stopReason === 'error') {
    throw new HTTPException(502, {
      message: 'The model couldn’t answer. Try again.',
    });
  }

  return answer.text;
}
