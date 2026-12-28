import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type {
  Conversation,
  Cursor,
  EntryRecord,
} from '@earendil-works/pi-durable';
import { MESSAGE_KIND } from '@lab/protocol/schemas';
import { z } from 'zod';

const messageDataSchema = z.object({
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
  scheduled: z.object({ run: z.number(), task: z.number() }).optional(),
  text: z.string().default(''),
});

export type MessageData = z.infer<typeof messageDataSchema>;

export function isMessage(entry: Pick<EntryRecord, 'kind'>) {
  return entry.kind === MESSAGE_KIND;
}

export function messageData(entry: Pick<EntryRecord, 'data' | 'kind'>) {
  return isMessage(entry)
    ? messageDataSchema.safeParse(entry.data).data
    : undefined;
}

export async function latestMessage(
  conversation: Conversation,
  cursor?: Cursor
): Promise<EntryRecord | undefined> {
  const page = await conversation.entries({}, 50, cursor, BACKGROUND_CONTEXT);

  const entry = page.items.find(isMessage);

  if (entry || page.next === undefined) {
    return entry;
  }

  return latestMessage(conversation, page.next);
}
