import { type Part, visible } from '@/lib/chat/parts';
import type { Reply, Row, Span } from '@/lib/chat/rows';
import type { Results } from '@/lib/chat/tool-results';
import type { TranscriptItem } from '@earendil-works/pi-durable';
import { assertNever } from '@lab/protocol/assert';
import { UNCHANGED_TOOL } from '@lab/protocol/schemas';

function joined(first: Span, second: Span): Span {
  return {
    end: Math.max(first.end, second.end),
    start: Math.min(first.start, second.start),
  };
}

type SavedReply = Extract<Reply, { state: 'saved' }>;

const replyCache = new WeakMap<SavedReply, WeakMap<SavedReply, SavedReply>>();

export function answerEnd(reply: SavedReply): number {
  return reply.rounds.at(-1)?.entryId ?? reply.entryId;
}

export function itemsAfter(items: readonly TranscriptItem[], after: number) {
  const reached = items.some(
    (item) => item.kind === 'entry' && item.entry.id <= after
  );

  return items.filter((item) => {
    switch (item.kind) {
      case 'earlier':
        return !reached;
      case 'entry':
        return item.entry.id > after;
      case 'gap':
        return item.upTo > after;
      default:
        return assertNever(item);
    }
  });
}

function savedReply(row: Row | undefined) {
  return row?.kind === 'assistant' && row.state === 'saved' ? row : undefined;
}

function mergeReply(first: SavedReply, second: SavedReply) {
  const cached = replyCache.get(first)?.get(second);

  if (cached) {
    return cached;
  }

  const merged = {
    ...first,
    parts: [...first.parts, ...second.parts],
    rounds: [
      ...first.rounds,
      ...second.rounds.map((round) => ({
        ...round,
        at: round.at + first.parts.length,
      })),
    ],
    span: joined(first.span, second.span),
  };

  const others = replyCache.get(first) ?? new WeakMap<SavedReply, SavedReply>();

  others.set(second, merged);
  replyCache.set(first, others);

  return merged;
}

export function mergeReplies(rows: readonly Row[]) {
  const merged: Row[] = [];

  for (const row of rows) {
    const first = savedReply(merged.at(-1));
    const second = savedReply(row);

    if (first && second) {
      merged[merged.length - 1] = mergeReply(first, second);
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
      asked.bubble.sender.kind !== 'schedule' ||
      !unchanged(row, results)
    ) {
      folded.push(row);
      continue;
    }

    folded.pop();

    const { entryId, sent: last } = asked;

    const { task } = asked.bubble.sender;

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
  return rows.findLast(({ row }) => 'entryId' in row && row.entryId <= entryId);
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
      state: 'streaming',
    };

    return [...rows.slice(0, -1), { key: last.key, row }];
  }

  const row: Row = {
    key: next,
    kind: 'assistant',
    parts: shown ? partial : noParts,
    state: 'streaming',
  };

  return [...rows, { key: next, row }];
}
