import type {
  Conversation,
  EntryDraft,
  EntryRecord,
  InboxItem,
} from '@earendil-works/pi-durable';
import { parseMessage, senderOf } from '@lab/protocol/messages';
import { MESSAGE_KIND } from '@lab/protocol/schemas';

import { entryPages } from './entries';

export type { MessageData } from '@lab/protocol/messages';

export const HANDOFF_KIND = 'lab.handoff';

export function isMessage(entry: Pick<EntryRecord, 'kind'>) {
  return entry.kind === MESSAGE_KIND;
}

type MessageEntry = Pick<EntryRecord, 'data' | 'kind'>;

export function storedMessage(entry: MessageEntry) {
  const data = isMessage(entry) ? parseMessage(entry.data) : undefined;

  return data && { ...data, text: data.text ?? '' };
}

export function messageData(entry: MessageEntry) {
  const data = storedMessage(entry);

  if (!data) {
    return undefined;
  }

  const { files, mentions, pointers = [], text } = data;

  return { files, mentions, pointers, sender: senderOf(data), text };
}

export function messagePerson(entry: MessageEntry) {
  const sender = messageData(entry)?.sender;

  return sender?.kind === 'person' ? sender : undefined;
}

export function messageSchedule(entry: MessageEntry) {
  const sender = messageData(entry)?.sender;

  return sender?.kind === 'schedule' ? sender : undefined;
}

export function queuedEntry(item: InboxItem): EntryDraft | undefined {
  return item.mode === 'write'
    ? (item.entry as unknown as EntryDraft)
    : item.entry;
}

export async function recentMessages(
  conversation: Conversation,
  since = Infinity
): Promise<EntryRecord[]> {
  const messages = new Array<EntryRecord>();

  for await (const items of entryPages(conversation)) {
    messages.push(...items.filter(isMessage));

    const reached = items.some(
      ({ model }) => (model?.[0]?.timestamp ?? Infinity) <= since
    );

    if (messages.length > 0 && reached) {
      return messages;
    }
  }

  return messages;
}

export async function latestMessage(conversation: Conversation) {
  const [latest] = await recentMessages(conversation);

  return latest;
}
