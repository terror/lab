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

  if (asker?.kind !== 'person') {
    return ownerId;
  }

  const [user] = await db
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(eq(schema.user.id, asker.id));

  return user?.id;
}

export async function chatPayer(
  chat: Chat & Place,
  at?: EntryId
): Promise<Payer | undefined> {
  const userId = await askerOf(chat, at);

  return userId === undefined
    ? undefined
    : { userId, workspaceId: chat.workspaceId };
}

export async function askedBy(userId: string, chats: readonly Chat[]) {
  const askers = await Promise.all(
    chats.map(async (chat) => (await askerOf(chat)) ?? chat.ownerId)
  );

  return new Set(
    chats.filter((_, index) => askers[index] === userId).map(({ id }) => id)
  );
}

export async function requirePayer(conversationId: ConversationId) {
  const payer = await chatPayer(await requireChat(conversationId));

  if (!payer) {
    throw new HTTPException(403, { message: ASKER_GONE });
  }

  return payer;
}
