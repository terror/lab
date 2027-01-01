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

export async function newestEntry(
  conversation: Conversation,
  { maxEntryId, minEntryId }: Pick<EntryQuery, 'maxEntryId' | 'minEntryId'> = {}
) {
  const { items } = await conversation.entries(
    { maxEntryId, minEntryId },
    1,
    undefined,
    BACKGROUND_CONTEXT
  );

  return items[0];
}
