import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import {
  type Conversation,
  ConversationBusy,
  configure,
} from '@earendil-works/pi-durable';
import type { modelSchema } from '@lab/protocol/schemas';
import { HTTPException } from 'hono/http-exception';
import type { z } from 'zod';

import { findModel, modelChange } from '../models/models';
import { checkSpend } from '../usage/spend';
import { markUnread } from './actions';

export async function retryAnswer(
  userId: string,
  conversation: Conversation,
  model: z.infer<typeof modelSchema> | undefined
) {
  await checkSpend(userId);

  const change = model
    ? modelChange(
        await findModel(model.provider, model.id),
        model.thinkingLevel
      )
    : {};

  try {
    await conversation.commit(async (tx) => {
      await configure(tx, conversation.id, change);
      await conversation.submit(tx, { type: 'continue' });
    }, BACKGROUND_CONTEXT);
  } catch (error) {
    if (error instanceof ConversationBusy) {
      throw new HTTPException(409, {
        message: 'Lab is already answering',
      });
    }

    throw error;
  }

  await markUnread(conversation.id);
}
