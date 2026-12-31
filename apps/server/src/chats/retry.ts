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
import { markUnread } from './changes';
import { answeredWell } from './ending';
import { firstQueuedAuthor } from './messages';
import { replacementModel } from './model';

export async function retryAnswer(
  userId: string,
  conversation: Conversation,
  model: z.infer<typeof modelSchema> | undefined
) {
  const payer = await chatPayer(await requireChat(conversation.id));

  const askers = [payer, (await firstQueuedAuthor(conversation.id))?.id];

  if (!askers.includes(userId)) {
    throw new HTTPException(403, {
      message: payer ? 'Only the person who asked can try again' : ASKER_GONE,
    });
  }

  await checkSpend(userId);

  const change = model
    ? await chosenChange(model)
    : ((await replacementModel(conversation.id)) ?? {});

  const well = await answeredWell(conversation);

  try {
    await conversation.commit(async (tx) => {
      await configure(tx, conversation.id, change);
      await conversation.admit(tx, { type: 'continue' });

      if (well) {
        throw new HTTPException(409, {
          message: 'The last answer didn’t fail',
        });
      }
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
