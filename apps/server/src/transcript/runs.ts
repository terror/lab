import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type {
  ConversationId,
  EntryId,
  SubmissionRecord,
} from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { runEndingTitles } from '@lab/protocol/alerts';
import { assertNever } from '@lab/protocol/assert';
import { failureEnding } from '@lab/protocol/failure';
import { type RunEnding, messageEnding } from '@lab/protocol/schemas';
import { and, asc, desc, eq, inArray, lt, ne } from 'drizzle-orm';

import { type Transaction, db } from '../core/db';
import { harness } from '../core/harness';
import { plain } from '../core/text';
import { latestMessage, messageSchedule } from './message-entry';

const table = schema.scheduledRun;

type Run = typeof table.$inferSelect;

type Task = typeof schema.scheduledTask.$inferSelect;

const REQUEST_PREFIX = 'schedule:';

const PAGE = 100;

export function runRequest(taskId: number, key: number | string) {
  return `${REQUEST_PREFIX}${taskId}:${key}`;
}

export function settlesRun({ requestId, status }: SubmissionRecord) {
  return (
    requestId?.startsWith(REQUEST_PREFIX) === true &&
    (status === 'done' || status === 'unanswered')
  );
}

export function submissionOf(
  conversationId: ConversationId,
  requestId: string
) {
  return harness().commit(
    (tx) => tx.submissionByRequest(conversationId, requestId),
    BACKGROUND_CONTEXT
  );
}

export async function wasSent({ conversationId, requestId }: Run) {
  return (
    conversationId !== null &&
    (await submissionOf(conversationId, requestId)) !== undefined
  );
}

async function hasReported(taskId: number) {
  return (
    (await db.$count(
      table,
      and(eq(table.taskId, taskId), eq(table.status, 'done'))
    )) > 0
  );
}

export async function startRun(
  task: Task,
  { due, requestId }: { due: boolean; requestId: string }
) {
  const quiet = due && task.quiet && (await hasReported(task.id));

  const [run] = await db
    .insert(table)
    .values({
      conversationId: task.conversationId,
      ownerId: task.ownerId,
      quiet,
      reported: !quiet,
      requestId,
      startedAt: new Date(),
      taskId: task.id,
    })
    .onConflictDoUpdate({ set: { requestId }, target: table.requestId })
    .returning();

  if (!run) {
    throw new Error('Unable to record the run.');
  }

  if (run.status === 'skipped') {
    await db
      .update(table)
      .set({ reason: null, reported: !run.quiet, status: 'running' })
      .where(eq(table.id, run.id));
  }

  return run;
}

export async function firstTry(requestId: string) {
  const [run] = await db
    .select({ startedAt: table.startedAt })
    .from(table)
    .where(eq(table.requestId, requestId));

  return run?.startedAt;
}

export async function skipRun(id: number, reason: string) {
  await db
    .update(table)
    .set({ reason, reported: false, status: 'skipped' })
    .where(eq(table.id, id));
}

export function openRuns(before: Date) {
  return db
    .select({ id: table.id, taskId: table.taskId })
    .from(table)
    .where(and(eq(table.status, 'running'), lt(table.startedAt, before)));
}

export async function giveUpUnsent(id: number) {
  const [run] = await db
    .select()
    .from(table)
    .where(and(eq(table.id, id), eq(table.status, 'running')));

  if (run && !(await wasSent(run))) {
    await skipRun(id, 'Lab stopped before this run could start');
  }
}

export async function moveRun(
  tx: Pick<Transaction, 'update'>,
  id: number,
  conversationId: ConversationId
) {
  await tx.update(table).set({ conversationId }).where(eq(table.id, id));
}

export async function noteRun(id: number, note: string) {
  await db.update(table).set({ note }).where(eq(table.id, id));
}

export async function quietRun(conversationId: ConversationId) {
  const conversation = await harness().conversation(
    conversationId,
    BACKGROUND_CONTEXT
  );

  const message = conversation && (await latestMessage(conversation));

  const id = message && messageSchedule(message)?.run;

  if (id === undefined) {
    return undefined;
  }

  const [run] = await db
    .select()
    .from(table)
    .where(
      and(eq(table.id, id), eq(table.status, 'running'), eq(table.quiet, true))
    );

  return run;
}

export async function unreported(ids: readonly number[]) {
  if (ids.length === 0) {
    return new Set<number>();
  }

  const rows = await db
    .select({ id: table.id })
    .from(table)
    .where(and(inArray(table.id, [...ids]), eq(table.reported, false)));

  return new Set(rows.map(({ id }) => id));
}

async function answerEnding(id: EntryId): Promise<RunEnding | undefined> {
  const entry = await harness().commit(
    (tx) => tx.entry(id),
    BACKGROUND_CONTEXT
  );

  const message = entry?.model?.at(-1);

  return message?.role === 'assistant' && message.stopReason === 'toolUse'
    ? 'spend_limit'
    : messageEnding(message);
}

type Outcome =
  | {
      answerId?: EntryId;
      entryId: EntryId | null;
      reason: string;
      status: 'failed';
    }
  | { answerId: EntryId; entryId: EntryId | null; status: 'done' | 'quiet' };

async function outcome(
  { id }: Run,
  submission: SubmissionRecord
): Promise<Outcome | undefined> {
  switch (submission.status) {
    case 'queued':
    case 'placed':
      return undefined;
    case 'unanswered':
      return {
        entryId: submission.entry ?? null,
        reason: failureEnding(submission),
        status: 'failed',
      };
    case 'done': {
      const { answer, entry } = submission;

      if (answer === undefined) {
        return undefined;
      }

      const placed = { answerId: answer, entryId: entry ?? null };

      // The note may have been saved since the run was read.
      const [saved] = await db
        .select({ note: table.note })
        .from(table)
        .where(eq(table.id, id));

      if (saved && saved.note !== null) {
        return { ...placed, status: 'quiet' };
      }

      const reason = await answerEnding(answer);

      return reason
        ? { ...placed, reason, status: 'failed' }
        : { ...placed, status: 'done' };
    }
    default:
      return assertNever(submission);
  }
}

async function failedBefore({ id, taskId }: Run) {
  if (taskId === null) {
    return false;
  }

  const [previous] = await db
    .select({ status: table.status })
    .from(table)
    .where(
      and(
        eq(table.taskId, taskId),
        lt(table.id, id),
        ne(table.status, 'skipped')
      )
    )
    .orderBy(desc(table.id))
    .limit(1);

  return previous?.status === 'failed';
}

async function reports(run: Run, status: Outcome['status']) {
  if (!run.quiet || status === 'done') {
    return true;
  }

  return status === 'failed' && !(await failedBefore(run));
}

export async function settleRuns(conversationId: ConversationId) {
  const open = await db
    .select()
    .from(table)
    .where(
      and(eq(table.conversationId, conversationId), eq(table.status, 'running'))
    )
    .orderBy(asc(table.id));

  for (const run of open) {
    const submission = await submissionOf(conversationId, run.requestId);

    const change = submission && (await outcome(run, submission));

    if (change) {
      await db
        .update(table)
        .set({ ...change, reported: await reports(run, change.status) })
        .where(eq(table.id, run.id));
    }
  }
}

export async function latestReports(ownerId: string) {
  const rows = await db
    .selectDistinctOn([table.taskId], {
      answerId: table.answerId,
      entryId: table.entryId,
      taskId: table.taskId,
    })
    .from(table)
    .where(
      and(
        eq(table.ownerId, ownerId),
        eq(table.reported, true),
        inArray(table.status, ['done', 'failed'])
      )
    )
    .orderBy(table.taskId, desc(table.id));

  return new Map(
    rows.map(({ answerId, entryId, taskId }) => [taskId, answerId ?? entryId])
  );
}

type RunResult =
  | { status: 'done'; text: string | null }
  | { status: 'failed'; text: RunEnding }
  | { status: 'quiet'; text: string }
  | { status: 'running'; text: null }
  | { status: 'skipped'; text: string };

export function isEnding(reason: string | null): reason is RunEnding {
  return reason !== null && Object.hasOwn(runEndingTitles, reason);
}

function runResult(
  { note, reason, status }: Run,
  answer: string | null
): RunResult {
  switch (status) {
    case 'done':
      return { status, text: answer === null ? null : plain(answer) };
    case 'failed':
      return { status, text: isEnding(reason) ? reason : 'faulted' };
    case 'quiet':
      return { status, text: note ?? 'Nothing new' };
    case 'running':
      return { status, text: null };
    case 'skipped':
      return { status, text: reason ?? 'Skipped' };
    default:
      return assertNever(status);
  }
}

export async function listRuns(taskId: number, before?: number) {
  const answer = schema.messageText;

  const chat = schema.conversation;

  const rows = await db
    .select({ answer: answer.text, readAt: chat.readAt, run: table })
    .from(table)
    .leftJoin(chat, eq(chat.id, table.conversationId))
    .leftJoin(answer, eq(answer.entryId, table.answerId))
    .where(
      and(
        eq(table.taskId, taskId),
        before === undefined ? undefined : lt(table.id, before)
      )
    )
    .orderBy(desc(table.id))
    .limit(PAGE + 1);

  const page = rows.slice(0, PAGE);

  return {
    next: rows.length > PAGE ? (page.at(-1)?.run.id ?? null) : null,
    runs: page.map(({ answer: text, readAt, run }) => ({
      entryId: run.answerId ?? run.entryId,
      id: run.id,
      quiet: run.quiet,
      startedAt: run.startedAt.toISOString(),
      unread:
        run.reported &&
        run.status !== 'running' &&
        readAt !== null &&
        run.startedAt > readAt,
      ...runResult(run, text),
    })),
  };
}
