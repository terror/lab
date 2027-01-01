import { type Part, visible } from '@/lib/chat/parts';
import type { Row, SavedRow, Span } from '@/lib/chat/rows';
import type { Results } from '@/lib/chat/tool-results';
import type { TranscriptItem } from '@earendil-works/pi-durable';
import { assertNever } from '@lab/protocol/assert';
import { wantsAnswer } from '@lab/protocol/messages';
import { UNCHANGED_TOOL } from '@lab/protocol/schemas';

function joined(first: Span, second: Span): Span {
  return {
    end: Math.max(first.end, second.end),
    start: Math.min(first.start, second.start),
  };
}

type SavedReply = Extract<SavedRow, { kind: 'assistant' }>;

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

export function mergeReplies(rows: readonly SavedRow[]) {
  const merged: SavedRow[] = [];

  for (const row of rows) {
    const last = merged.at(-1);

    if (last?.kind === 'assistant' && row.kind === 'assistant') {
      merged[merged.length - 1] = mergeReply(last, row);
    } else {
      merged.push(row);
    }
  }

  return merged;
}

function unchanged(reply: SavedReply, results: Results) {
  return reply.parts.some(
    (part) =>
      part.type === 'toolCall' &&
      part.name === UNCHANGED_TOOL &&
      results.get(part.id)?.status === 'done'
  );
}

export function foldChecks(rows: readonly SavedRow[], results: Results) {
  const folded: SavedRow[] = [];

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

export type KeyedRow<Shown extends Row = Row> = { key: string; row: Shown };

export function keyRows(rows: readonly SavedRow[]) {
  const keyed: KeyedRow<SavedRow>[] = [];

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

export function taskAnswers(rows: readonly KeyedRow[]) {
  const answers = new Set<Row>();

  let scheduled = false;

  for (const { row } of rows) {
    if (row.kind === 'user' && wantsAnswer(row.bubble.sender)) {
      scheduled = row.bubble.sender.kind === 'schedule';
    }

    if (row.kind === 'assistant' && scheduled) {
      answers.add(row);
    }
  }

  return answers;
}

export function taskRun(rows: readonly KeyedRow[]) {
  const asked = rows.findLastIndex(({ row }) => row.kind === 'user');

  const prompt = rows[asked];
  const answer = rows[asked + 1];

  return prompt?.row.kind === 'user' &&
    prompt.row.bubble.sender.kind === 'schedule' &&
    answer
    ? { answer: answer.key, prompt: prompt.key }
    : undefined;
}

export function rowAt(rows: readonly KeyedRow<SavedRow>[], entryId: number) {
  return rows.findLast(({ row }) => 'entryId' in row && row.entryId <= entryId);
}

const noParts: readonly Part[] = [];

export function streamRows(
  { next, rows }: ReturnType<typeof keyRows>,
  partial: readonly Part[],
  running = false
): readonly KeyedRow[] {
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
