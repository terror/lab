import { imageSource } from '@/lib/data/attachments';
import { client } from '@/lib/data/client';
import type { Fork } from '@/lib/data/conversations';
import type { ModelKey } from '@/lib/data/models';
import {
  CompactionEntry,
  type EntryRecord,
  type InboxState,
  type LiveState,
  type TranscriptItem,
} from '@earendil-works/pi-durable';
import { assertNever } from '@lab/server/assert';
import { MESSAGE_KIND, UNCHANGED_TOOL } from '@lab/server/schemas';
import { z } from 'zod';

export type Part =
  | { type: 'text'; text: string }
  | { type: 'thinking'; thinking: string; redacted?: boolean }
  | {
      type: 'toolCall';
      id: string;
      name: string;
      arguments: Record<string, unknown>;
    };

export type Call = Extract<Part, { type: 'toolCall' }>;

export type ToolResult = {
  details?: unknown;
  output: string;
  span?: Span;
  status: 'done' | 'failed' | 'stopped';
};

export type ToolProgress = {
  details?: unknown;
  output?: string;
  status: 'pending' | 'running' | 'done';
};

export type Results = ReadonlyMap<string, ToolResult>;

export type Progress = ReadonlyMap<string, ToolProgress>;

export type Gap = Extract<TranscriptItem, { kind: 'gap' }>;

type Content = string | readonly { type: string; text?: string }[];

function contentText(content: Content | undefined) {
  if (content === undefined) {
    return '';
  }

  if (typeof content === 'string') {
    return content;
  }

  return content
    .map((part) => (part.type === 'text' ? (part.text ?? '') : ''))
    .join('');
}

export type BubbleFile = { name: string; uploadId?: string };

export type UserBubble = {
  files?: BubbleFile[];
  id: string;
  images?: string[];
  text: string;
};

const userKinds = new Set([MESSAGE_KIND, 'pi.user']);

const imagePartSchema = z.object({
  data: z.string(),
  mimeType: z.string(),
  type: z.literal('image'),
});

const diagnosticsSchema = z.object({
  diagnostics: z.array(z.object({ code: z.string() })),
});

const messageDataSchema = z.object({
  files: z
    .array(
      z.object({
        name: z.string(),
        type: z.enum(['file', 'image']),
        uploadId: z.string().optional(),
      })
    )
    .optional(),
  scheduled: z.object({ task: z.number() }).optional().catch(undefined),
  text: z.string().optional(),
});

export type Versions = { chats: readonly number[]; index: number };

function imageParts(content: unknown) {
  if (!Array.isArray(content)) {
    return [];
  }

  return content.flatMap((part: unknown) => {
    const image = imagePartSchema.safeParse(part);

    return image.success ? [image.data] : [];
  });
}

function messageImages(chatId: number, content: unknown, entry: EntryRecord) {
  return imageParts(content).map((image, index) => {
    if (image.data) {
      return imageSource(image);
    }

    return client.conversations[':id'].entries[':entryId'].images[
      ':index'
    ].$url({
      param: {
        entryId: String(entry.id),
        id: String(chatId),
        index: String(index),
      },
    }).href;
  });
}

function resultStatus(isError: boolean, data: unknown): ToolResult['status'] {
  const aborted = diagnosticsSchema
    .safeParse(data)
    .data?.diagnostics.some(({ code }) => code === 'aborted');

  if (aborted) {
    return 'stopped';
  }

  return isError ? 'failed' : 'done';
}

type ResultMessage = Extract<
  NonNullable<EntryRecord['model']>[number],
  { role: 'toolResult' }
>;

const resultCache = new WeakMap<
  EntryRecord,
  { result: ToolResult; start: number | undefined }
>();

function cachedResult(
  entry: EntryRecord,
  message: ResultMessage,
  start: number | undefined
) {
  const cached = resultCache.get(entry);

  if (cached && cached.start === start) {
    return cached.result;
  }

  const result: ToolResult = {
    details: message.details,
    output: contentText(message.content),
    span: start === undefined ? undefined : { end: message.timestamp, start },
    status: resultStatus(message.isError, entry.data),
  };

  resultCache.set(entry, { result, start });

  return result;
}

export function toolResults(items: readonly TranscriptItem[]) {
  const issued = new Map<string, number>();
  const results = new Map<string, ToolResult>();

  for (const item of items) {
    if (item.kind !== 'entry') {
      continue;
    }

    const message = item.entry.model?.[0];

    if (!message) {
      continue;
    }

    switch (message.role) {
      case 'assistant':
        for (const part of message.content) {
          if (part.type === 'toolCall') {
            issued.set(part.id, message.timestamp + (message.durationMs ?? 0));
          }
        }

        break;
      case 'system':
      case 'user':
        break;
      case 'toolResult': {
        const start = issued.get(message.toolCallId);

        results.set(
          message.toolCallId,
          cachedResult(item.entry, message, start)
        );

        break;
      }
      default:
        assertNever(message);
    }
  }

  return results;
}

export function sameResults(first: Results, second: Results) {
  return (
    first.size === second.size &&
    [...first].every(([id, result]) => second.get(id) === result)
  );
}

export function toolProgress(tools: LiveState['tools'] | undefined) {
  return new Map<string, ToolProgress>(
    (tools ?? []).map(({ callId, details, output, status }) => [
      callId,
      { details, output, status },
    ])
  );
}

export type Row =
  | { key: string; kind: 'earlier' }
  | { gap: Gap; key: string; kind: 'gap' }
  | {
      entryId?: number;
      key: string;
      kind: 'assistant';
      model?: ModelKey;
      parts: readonly Part[];
      rounds?: readonly Round[];
      span?: Span;
      streaming?: boolean;
    }
  | {
      bubble: UserBubble;
      entryId: number;
      key: string;
      kind: 'user';
      sent?: number;
      task?: number;
    }
  | {
      count: number;
      entryId: number;
      key: string;
      kind: 'checks';
      last: number | undefined;
      task: number;
    }
  | { key: string; kind: 'compaction' };

export type Span = { end: number; start: number };

export type Round = {
  at: number;
  entryId?: number;
  parts: number;
  span: Span;
};

function joined(first: Span | undefined, second: Span | undefined) {
  if (!first || !second) {
    return first ?? second;
  }

  return {
    end: Math.max(first.end, second.end),
    start: Math.min(first.start, second.start),
  };
}

function shifted(
  first: readonly Round[] | undefined,
  second: readonly Round[] | undefined,
  by: number
) {
  const moved = second?.map((round) => ({ ...round, at: round.at + by }));

  return first && moved ? [...first, ...moved] : (first ?? moved);
}

export function visible(parts: readonly Part[]) {
  return parts.some((part) => {
    switch (part.type) {
      case 'text':
        return part.text.length > 0;
      case 'thinking':
        return false;
      case 'toolCall':
        return true;
      default:
        return assertNever(part);
    }
  });
}

function rowsFor(chatId: number, item: TranscriptItem): Row[] {
  switch (item.kind) {
    case 'earlier':
      return [{ key: 'earlier', kind: 'earlier' }];
    case 'entry':
      return entryRows(chatId, item.entry);
    case 'gap':
      return [{ gap: item, key: `gap-${item.after}`, kind: 'gap' }];
    default:
      return assertNever(item);
  }
}

function entryRows(chatId: number, entry: EntryRecord): Row[] {
  const key = `entry-${entry.id}`;
  const message = entry.model?.[0];

  if (message?.role === 'assistant') {
    const span = {
      end: message.timestamp + (message.durationMs ?? 0),
      start: message.timestamp,
    };

    const model = { id: message.model, provider: message.provider };

    return visible(message.content)
      ? [
          {
            entryId: entry.id,
            key,
            kind: 'assistant',
            model,
            parts: message.content,
            rounds: [
              {
                at: 0,
                entryId: entry.id,
                parts: message.content.length,
                span,
              },
            ],
            span,
          },
        ]
      : [];
  }

  if (entry.kind === CompactionEntry.kind) {
    return [{ key, kind: 'compaction' }];
  }

  if (!userKinds.has(entry.kind)) {
    return [];
  }

  const bubble = messageBubble(
    key,
    entry.data,
    message?.content,
    messageImages(chatId, message?.content, entry)
  );

  if (!bubble.text && bubble.images.length === 0 && bubble.files.length === 0) {
    return [];
  }

  return [
    {
      bubble,
      entryId: entry.id,
      key,
      kind: 'user',
      sent: message?.timestamp,
      task: messageDataSchema.safeParse(entry.data).data?.scheduled?.task,
    },
  ];
}

function messageBubble(
  id: string,
  data: unknown,
  content: Parameters<typeof contentText>[0],
  images: string[]
) {
  const message = messageDataSchema.safeParse(data).data;

  const files = (message?.files ?? [])
    .filter(({ type }) => type === 'file')
    .map(({ name, uploadId }) => ({ name, uploadId }));

  return { files, id, images, text: message?.text ?? contentText(content) };
}

export function queuedMessages(inbox: InboxState | undefined) {
  return (inbox?.items ?? []).flatMap((item) => {
    if (item.mode === 'write') {
      return [];
    }

    const bubble = messageBubble(
      `queued-${item.id}`,
      item.entry?.data,
      item.content,
      imageParts(item.content).map(imageSource)
    );

    return [{ bubble, submission: Number(item.id) }];
  });
}

export function ownsPlan(row: Row, callId: string | null | undefined) {
  return (
    row.kind === 'assistant' &&
    row.parts.some((part) => part.type === 'toolCall' && part.id === callId)
  );
}

const rowCache = new WeakMap<object, Row[]>();

export function cachedRows(chatId: number, item: TranscriptItem) {
  const source = item.kind === 'entry' ? item.entry : item;

  const cached = rowCache.get(source);

  if (cached) {
    return cached;
  }

  const rows = rowsFor(chatId, item);

  rowCache.set(source, rows);

  return rows;
}

type Reply = Extract<Row, { kind: 'assistant' }>;

const replyCache = new WeakMap<Reply, WeakMap<Reply, Reply>>();

function mergeReply(first: Reply, second: Reply) {
  const cached = replyCache.get(first)?.get(second);

  if (cached) {
    return cached;
  }

  const merged = {
    ...first,
    parts: [...first.parts, ...second.parts],
    rounds: shifted(first.rounds, second.rounds, first.parts.length),
    span: joined(first.span, second.span),
  };

  const others = replyCache.get(first) ?? new WeakMap<Reply, Reply>();

  others.set(second, merged);
  replyCache.set(first, others);

  return merged;
}

export function mergeReplies(rows: readonly Row[]) {
  const merged: Row[] = [];

  for (const row of rows) {
    const last = merged.at(-1);

    if (row.kind === 'assistant' && last?.kind === 'assistant') {
      merged[merged.length - 1] = mergeReply(last, row);
    } else {
      merged.push(row);
    }
  }

  return merged;
}

function unchanged(reply: Reply, results: Results) {
  return reply.parts.some(
    (part) =>
      part.type === 'toolCall' &&
      part.name === UNCHANGED_TOOL &&
      results.get(part.id)?.status === 'done'
  );
}

export function foldChecks(rows: readonly Row[], results: Results) {
  const folded: Row[] = [];

  for (const row of rows) {
    const asked = folded.at(-1);

    if (
      row.kind !== 'assistant' ||
      asked?.kind !== 'user' ||
      asked.task === undefined ||
      !unchanged(row, results)
    ) {
      folded.push(row);
      continue;
    }

    folded.pop();

    const { entryId, sent: last, task } = asked;

    const checks = folded.at(-1);

    if (checks?.kind === 'checks' && checks.task === task) {
      folded[folded.length - 1] = { ...checks, count: checks.count + 1, last };
    } else {
      folded.push({
        count: 1,
        entryId,
        key: `checks-${entryId}`,
        kind: 'checks',
        last,
        task,
      });
    }
  }

  return folded;
}

export type KeyedRow = { key: string; row: Row };

export function keyRows(rows: readonly Row[]) {
  const keyed: KeyedRow[] = [];

  let count = 0;

  let user = 'start';

  for (const row of rows) {
    switch (row.kind) {
      case 'assistant':
        count += 1;
        keyed.push({ key: `reply-${user}-${count}`, row });
        break;
      case 'checks':
      case 'compaction':
      case 'earlier':
      case 'gap':
        keyed.push({ key: row.key, row });
        break;
      case 'user':
        count = 0;
        user = row.key;
        keyed.push({ key: row.key, row });
        break;
      default:
        assertNever(row);
    }
  }

  return { next: `reply-${user}-${count + 1}`, rows: keyed };
}

export function rowAt(rows: readonly KeyedRow[], entryId: number) {
  return rows.findLast(
    ({ row }) =>
      (row.kind === 'assistant' ||
        row.kind === 'checks' ||
        row.kind === 'user') &&
      row.entryId !== undefined &&
      row.entryId <= entryId
  );
}

export function missingAt(items: readonly TranscriptItem[], entryId: number) {
  const oldest = items.find((item) => item.kind === 'entry')?.entry.id ?? 0;

  return items.find((item) => {
    switch (item.kind) {
      case 'earlier':
        return entryId < oldest;
      case 'entry':
        return false;
      case 'gap':
        return item.after < entryId && entryId < item.upTo;
      default:
        return assertNever(item);
    }
  });
}

const noParts: readonly Part[] = [];

export function streamRows(
  { next, rows }: ReturnType<typeof keyRows>,
  partial: readonly Part[],
  running = false
) {
  const last = rows.at(-1);

  const shown = visible(partial);

  if (!shown && (!running || last?.row.kind === 'assistant')) {
    return rows;
  }

  if (last?.row.kind === 'assistant') {
    const row: Row = {
      key: last.key,
      kind: 'assistant',
      parts: [...last.row.parts, ...partial],
      rounds: last.row.rounds,
      span: last.row.span,
      streaming: true,
    };

    return [...rows.slice(0, -1), { key: last.key, row }];
  }

  const row: Row = {
    key: next,
    kind: 'assistant',
    parts: shown ? partial : noParts,
    streaming: true,
  };

  return [...rows, { key: next, row }];
}

export function ownResults(row: Row, results: Results): Results {
  const calls =
    row.kind === 'assistant'
      ? row.parts.filter((part) => part.type === 'toolCall')
      : [];

  return new Map(
    calls.flatMap(({ id }) => {
      const result = results.get(id);

      return result ? [[id, result] as const] : [];
    })
  );
}

export function toolHistory(rows: readonly Row[], results: Results) {
  return rows
    .flatMap((row) => (row.kind === 'assistant' ? row.parts : []))
    .flatMap((part) =>
      part.type === 'toolCall'
        ? [
            {
              args: part.arguments,
              details: results.get(part.id)?.details,
              name: part.name,
            },
          ]
        : []
    );
}

export function versionRows(
  rows: readonly Row[],
  forks: readonly Fork[],
  current: number
) {
  const placed = new Map<Row, Versions>();

  for (const { after, chats } of forks) {
    const index = rows.findIndex(
      (row) =>
        (row.kind === 'assistant' || row.kind === 'user') &&
        row.entryId !== undefined &&
        row.entryId > (after ?? 0)
    );

    const row = rows[index];
    const previous = rows[index - 1];

    if (row && previous?.kind !== 'earlier' && previous?.kind !== 'gap') {
      placed.set(row, { chats, index: chats.indexOf(current) });
    }
  }

  return placed;
}
