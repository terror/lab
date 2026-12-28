import { assertNever } from '@lab/protocol/assert';
import { UNCHANGED_TOOL } from '@lab/protocol/schemas';

import { type Part, visible } from './parts';
import type { Round, Row, Span } from './rows';
import type { Results } from './tool-results';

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
