import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type {
  Conversation,
  EntryDraft,
  EntryRecord,
  InboxItem,
} from '@earendil-works/pi-durable';
import { pages } from '@lab/harness';
import { MESSAGE_KIND } from '@lab/protocol/schemas';
import { z } from 'zod';

const messageDataSchema = z.object({
  agent: z.string().optional(),
  asked: z.boolean().optional(),
  author: z.object({ id: z.string(), name: z.string() }).optional(),
  files: z
    .array(
      z.object({
        name: z.string(),
        text: z.string().optional(),
        type: z.enum(['file', 'image']),
        uploadId: z.string().optional(),
      })
    )
    .default([]),
  mentions: z.array(z.string()).optional(),
  scheduled: z.object({ run: z.number(), task: z.number() }).optional(),
  text: z.string().default(''),
});

export const HANDOFF_KIND = 'lab.handoff';

export type MessageData = z.infer<typeof messageDataSchema>;

export function isMessage(entry: Pick<EntryRecord, 'kind'>) {
  return entry.kind === MESSAGE_KIND;
}

export function messageData(entry: Pick<EntryRecord, 'data' | 'kind'>) {
  return isMessage(entry)
    ? messageDataSchema.safeParse(entry.data).data
    : undefined;
}

export function queuedEntry(item: InboxItem): EntryDraft | undefined {
  return item.mode === 'write'
    ? (item.entry as unknown as EntryDraft)
    : item.entry;
}

export async function recentMessages(
  conversation: Conversation
): Promise<EntryRecord[]> {
  for await (const items of pages((cursor) =>
    conversation.entries({}, 50, cursor, BACKGROUND_CONTEXT)
  )) {
    const messages = items.filter(isMessage);

    if (messages.length > 0) {
      return messages;
    }
  }

  return [];
}

export async function latestMessage(conversation: Conversation) {
  const [latest] = await recentMessages(conversation);

  return latest;
}
