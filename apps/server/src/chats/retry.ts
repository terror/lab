import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import {
  type Conversation,
  ConversationBusy,
  configure,
} from '@earendil-works/pi-durable';
import type { modelSchema } from '@lab/protocol/schemas';
import { HTTPException } from 'hono/http-exception';
import type { z } from 'zod';

import { requireChat } from '../core/records';
import { chosenChange } from '../models/models';
import { ASKER_GONE, chatPayer } from '../transcript/payer';
import { checkSpend } from '../usage/spend';
import { markUnread } from './actions';
import { firstQueuedAuthor } from './messages';
import { replacementModel } from './model';

export async function retryAnswer(
  userId: string,
  conversation: Conversation,
  model: z.infer<typeof modelSchema> | undefined
) {
  const chat = await requireChat(conversation.id);

  const payer = await chatPayer(chat);

  const askers = [
    payer?.userId,
    (await firstQueuedAuthor(conversation.id))?.id,
  ];

  if (!askers.includes(userId)) {
    throw new HTTPException(403, {
      message: payer ? 'Only the person who asked can try again' : ASKER_GONE,
    });
  }

  await checkSpend({ userId, workspaceId: chat.workspaceId });

  const change = model
    ? await chosenChange(chat.workspaceId, model)
    : ((await replacementModel(conversation.id)) ?? {});

  try {
    await conversation.commit(async (tx) => {
      await configure(tx, conversation.id, change);
      await conversation.admit(tx, { type: 'continue' });
    }, BACKGROUND_CONTEXT);
  } catch (error) {
    if (error instanceof ConversationBusy) {
      throw new HTTPException(409, {
        message: 'Lab is already answering',
      });
    }

    throw error;
  }

  await markUnread(userId, conversation.id);
}
