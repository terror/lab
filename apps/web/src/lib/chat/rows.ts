import type { Gap } from '@/lib/data/conversation-stream';
import type { ModelKey } from '@/lib/data/models';
import {
  CompactionEntry,
  type EntryRecord,
  type TranscriptItem,
} from '@earendil-works/pi-durable';
import { assertNever } from '@lab/protocol/assert';
import { CONTINUE_PROMPT, MESSAGE_KIND } from '@lab/protocol/schemas';

import { entryBubble, type UserBubble } from './bubbles';
import { type Part, visible } from './parts';

export type Row =
  | { key: string; kind: 'earlier' }
  | { gap: Gap; key: string; kind: 'gap' }
  | {
      entryId: number;
      key: string;
      kind: 'assistant';
      model: ModelKey;
      parts: readonly Part[];
      rounds: readonly Round[];
      span: Span;
      state: 'saved';
    }
  | {
      key: string;
      kind: 'assistant';
      parts: readonly Part[];
      rounds?: readonly Round[];
      span?: Span;
      state: 'streaming';
    }
  | {
      bubble: UserBubble;
      entryId: number;
      key: string;
      kind: 'user';
      sent?: number;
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

export type SavedRow = Exclude<Row, { state: 'streaming' }>;

export type Reply = Extract<Row, { kind: 'assistant' }>;

export type Span = { end: number; start: number };

export type Round = {
  at: number;
  entryId?: number;
  parts: number;
  span: Span;
};

const userKinds = new Set([MESSAGE_KIND, 'pi.user']);

function rowsFor(chatId: number, item: TranscriptItem): SavedRow[] {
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

function entryRows(chatId: number, entry: EntryRecord): SavedRow[] {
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
            state: 'saved',
          },
        ]
      : [];
  }

  if (entry.kind === CompactionEntry.kind) {
    return [{ key, kind: 'compaction' }];
  }

  if (!userKinds.has(entry.kind) || message?.content === CONTINUE_PROMPT) {
    return [];
  }

  const bubble = entryBubble(chatId, key, entry);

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
    },
  ];
}

const rowCache = new WeakMap<object, SavedRow[]>();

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

export function ownsPlan(row: Row, callId: string | null | undefined) {
  return (
    row.kind === 'assistant' &&
    row.parts.some((part) => part.type === 'toolCall' && part.id === callId)
  );
}
