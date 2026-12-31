import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type {
  Conversation,
  ConversationId,
  EntryId,
} from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { type Sender, wantsAnswer } from '@lab/protocol/messages';
import { eq } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';

import { db } from '../core/db';
import { harness } from '../core/harness';
import { policy } from '../core/policy';
import { type Place, isShared, requireChat } from '../core/records';
import type { Payer } from '../core/standing';
import { entryPages } from './entries';
import { messageData } from './message-entry';

export const ASKER_GONE = 'The person who asked no longer uses Lab';

type Chat = { id: ConversationId; ownerId: string };

async function latestAsker(
  conversation: Conversation,
  maxEntryId?: EntryId
): Promise<Sender | undefined> {
  for await (const items of entryPages(conversation, { maxEntryId })) {
    const asker = items
      .flatMap((entry) => messageData(entry)?.sender ?? [])
      .find(wantsAnswer);

    if (asker) {
      return asker;
    }
  }

  return undefined;
}

async function askerOf({ id, ownerId }: Chat, at?: EntryId) {
  if (!(await isShared(id))) {
    return ownerId;
  }

  const conversation = await harness().conversation(id, BACKGROUND_CONTEXT);

  const asker = conversation && (await latestAsker(conversation, at));

  return asker?.kind === 'person' ? asker.id : ownerId;
}

export async function chatPayer(
  chat: Chat & Place,
  at?: EntryId
): Promise<Payer | undefined> {
  const userId = await askerOf(chat, at);

  const payer = { userId, workspaceId: chat.workspaceId };

  if (userId === chat.ownerId) {
    return payer;
  }

  const [user] = await db
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(eq(schema.user.id, userId));

  return user && payer;
}

async function answererOf(chat: Chat) {
  const asker = await askerOf(chat);

  return asker === chat.ownerId || (await policy(asker)).active
    ? asker
    : chat.ownerId;
}

export async function askedBy(userId: string, chats: readonly Chat[]) {
  const answerers = await Promise.all(chats.map(answererOf));

  return new Set(
    chats.filter((_, index) => answerers[index] === userId).map(({ id }) => id)
  );
}

export async function requirePayer(conversationId: ConversationId) {
  const payer = await chatPayer(await requireChat(conversationId));

  if (!payer) {
    throw new HTTPException(403, { message: ASKER_GONE });
  }

  return payer;
}
