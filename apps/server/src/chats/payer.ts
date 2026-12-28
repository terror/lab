import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type {
  Conversation,
  ConversationId,
  Cursor,
  EntryId,
} from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { eq } from 'drizzle-orm';

import { db } from '../core/db';
import { harness } from '../core/harness';
import { isShared, requireChat } from '../core/records';
import { type MessageData, messageData } from './message-entry';

async function latestAsk(
  conversation: Conversation,
  maxEntryId?: EntryId,
  cursor?: Cursor
): Promise<MessageData | undefined> {
  const page = await conversation.entries(
    { maxEntryId },
    50,
    cursor,
    BACKGROUND_CONTEXT
  );

  const ask = page.items
    .flatMap((entry) => messageData(entry) ?? [])
    .find(({ asked, author }) => asked || !author);

  if (ask || page.next === undefined) {
    return ask;
  }

  return latestAsk(conversation, maxEntryId, page.next);
}

export async function chatPayer(
  { id, ownerId }: { id: ConversationId; ownerId: string },
  at?: EntryId
) {
  if (!(await isShared(id))) {
    return ownerId;
  }

  const conversation = await harness().conversation(id, BACKGROUND_CONTEXT);

  const author = conversation && (await latestAsk(conversation, at))?.author;

  if (!author) {
    return ownerId;
  }

  const [user] = await db
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(eq(schema.user.id, author.id));

  return user?.id ?? ownerId;
}

export async function askedBy(
  userId: string,
  chats: readonly { id: ConversationId; ownerId: string }[]
) {
  const payers = await Promise.all(chats.map((chat) => chatPayer(chat)));

  return new Set(
    chats.filter((_, index) => payers[index] === userId).map(({ id }) => id)
  );
}

export async function requirePayer(conversationId: ConversationId) {
  return chatPayer(await requireChat(conversationId));
}
