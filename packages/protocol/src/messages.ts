import { z } from 'zod';

import { assertNever } from './assert';
import { pointerSchema } from './schemas';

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
  pointers: z.array(pointerSchema).optional().catch(undefined),
  scheduled: z
    .object({
      agent: z.string().optional(),
      run: z.number(),
      task: z.number(),
    })
    .optional()
    .catch(undefined),
  text: z.string().optional(),
});

export type MessageData = z.infer<typeof messageDataSchema>;

type Person = { id: string; kind: 'person'; name: string };

type Unasked =
  | { kind: 'agent'; name: string }
  | { kind: 'owner' }
  | { agent?: string; kind: 'schedule'; run: number; task: number };

export type Writer = Person | Unasked;

export type Sender = (Person & { asked: boolean }) | Unasked;

type StoredSender = Pick<
  MessageData,
  'agent' | 'asked' | 'author' | 'scheduled'
>;

export function parseMessage(data: unknown) {
  return messageDataSchema.safeParse(data).data;
}

export function senderOf({
  agent,
  asked,
  author,
  scheduled,
}: StoredSender): Sender {
  if (agent !== undefined) {
    return { kind: 'agent', name: agent };
  }

  if (scheduled) {
    return { kind: 'schedule', ...scheduled };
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

export function storedSender(writer: Writer, asked: boolean): StoredSender {
  switch (writer.kind) {
    case 'agent':
      return { agent: writer.name };
    case 'owner':
      return {};
    case 'person':
      return { asked, author: { id: writer.id, name: writer.name } };
    case 'schedule':
      return {
        scheduled: { agent: writer.agent, run: writer.run, task: writer.task },
      };
    default:
      return assertNever(writer);
  }
}

// The coding agent a message comes from, which wrote it or made its task.
export function agentOf(sender: Sender | Writer) {
  switch (sender.kind) {
    case 'agent':
      return sender.name;
    case 'schedule':
      return sender.agent;
    case 'owner':
    case 'person':
      return undefined;
    default:
      return assertNever(sender);
  }
}

export function wantsAnswer(sender: Sender) {
  return sender.kind !== 'person' || sender.asked;
}
