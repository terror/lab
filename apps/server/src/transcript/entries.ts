import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { Conversation, EntryQuery } from '@earendil-works/pi-durable';
import { pages } from '@lab/harness';

export function entryPages(
  conversation: Conversation,
  query: Omit<EntryQuery, 'conversationId'> = {},
  size = 50
) {
  return pages((cursor) =>
    conversation.entries(query, size, cursor, BACKGROUND_CONTEXT)
  );
}
