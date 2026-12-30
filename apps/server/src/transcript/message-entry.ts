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

export type Sender =
  | { kind: 'agent'; name: string }
  | { kind: 'owner' }
  | { asked: boolean; id: string; kind: 'person'; name: string }
  | { kind: 'schedule'; run: number; task: number };

export function isMessage(entry: Pick<EntryRecord, 'kind'>) {
  return entry.kind === MESSAGE_KIND;
}

type MessageEntry = Pick<EntryRecord, 'data' | 'kind'>;

export function storedMessage(entry: MessageEntry) {
  return isMessage(entry)
    ? messageDataSchema.safeParse(entry.data).data
    : undefined;
}

function senderOf({ agent, asked, author, scheduled }: MessageData): Sender {
  if (agent !== undefined) {
    return { kind: 'agent', name: agent };
  }

  if (scheduled) {
    return { kind: 'schedule', run: scheduled.run, task: scheduled.task };
  }

  if (author) {
    return {
      asked: asked !== false,
      id: author.id,
      kind: 'person',
      name: author.name,
    };
  }

  return { kind: 'owner' };
}

export function messageData(entry: MessageEntry) {
  const data = storedMessage(entry);

  if (!data) {
    return undefined;
  }

  const { files, mentions, text } = data;

  return { files, mentions, sender: senderOf(data), text };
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

  for await (const items of pages((cursor) =>
    conversation.entries({}, 50, cursor, BACKGROUND_CONTEXT)
  )) {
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
