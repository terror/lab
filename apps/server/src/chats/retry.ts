import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import {
  type Conversation,
  ConversationBusy,
  configure,
} from '@earendil-works/pi-durable';
import type { modelSchema } from '@lab/protocol/schemas';
import { HTTPException } from 'hono/http-exception';
import type { z } from 'zod';

import { workspaceOf } from '../core/workspaces';
import { chosenChange } from '../models/models';
import { requirePayer } from '../transcript/payer';
import { checkSpend } from '../usage/spend';
import { markUnread } from './actions';
import { firstQueuedAuthor } from './messages';
import { replacementModel } from './model';

export async function retryAnswer(
  userId: string,
  conversation: Conversation,
  model: z.infer<typeof modelSchema> | undefined
) {
  const askers = [
    await requirePayer(conversation.id),
    (await firstQueuedAuthor(conversation.id))?.id,
  ];

  if (!askers.includes(userId)) {
    throw new HTTPException(403, {
      message: 'Only the person who asked can try again',
    });
  }

  await checkSpend(userId);

  const change = model
    ? await chosenChange(await workspaceOf(conversation.id), model)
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
