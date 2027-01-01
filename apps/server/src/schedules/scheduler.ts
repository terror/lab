import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { schema } from '@lab/db';
import { onceAt } from '@lab/protocol/schedules';
import { and, eq, lte } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';

import { chatState } from '../chats/activity';
import { submitMessage } from '../chats/messages';
import { project } from '../chats/projections';
import { createChat, startOnce } from '../chats/start';
import { db } from '../core/db';
import { harness } from '../core/harness';
import { policy } from '../core/policy';
import { report } from '../core/report';
import { every, inOrder } from '../core/turns';
import { chosenChange } from '../models/models';
import {
  firstTry,
  giveUpUnsent,
  moveRun,
  openRuns,
  runRequest,
  skipRun,
  startRun,
  wasSent,
} from '../transcript/runs';
import { toTask, transitionTask } from './service';

const table = schema.scheduledTask;

type Row = typeof table.$inferSelect;

type Run = { dueAt?: Date; key?: string };

const POLL_MS = 30_000;

const RETRY_MS = 5 * 60_000;

async function waiting({ conversationId }: Row) {
  if (conversationId === null) {
    return false;
  }

  const { activity, queued } = await chatState(conversationId);

  return queued && activity !== 'stalled';
}

async function sendRun(
  row: Row,
  { due, id: run, requestId }: { due: boolean; id: number; requestId: string }
) {
  if (due && !onceAt(row.cron) && (await waiting(row))) {
    throw new HTTPException(409, {
      message: 'Skipped because the last run is still waiting',
    });
  }

  const draft = {
    attachments: [],
    content: row.prompt,
    requestId,
    writer: {
      agent: row.agent ?? undefined,
      kind: 'schedule' as const,
      run,
      task: row.id,
    },
  };

  const [chat] = row.conversationId
    ? await db
        .select({
          deletedAt: schema.conversation.deletedAt,
          id: schema.conversation.id,
        })
        .from(schema.conversation)
        .where(eq(schema.conversation.id, row.conversationId))
    : [];

  if (chat?.deletedAt) {
    throw new HTTPException(409, {
      message: 'This task’s chat is in the Trash',
    });
  }

  const conversation =
    chat && (await harness().conversation(chat.id, BACKGROUND_CONTEXT));

  if (conversation) {
    await moveRun(db, run, conversation.id);
    await submitMessage(conversation, draft);
    return;
  }

  const id = await startOnce(row.ownerId, requestId, async () =>
    createChat(row.ownerId, {
      change: await chosenChange(),
      draft,
      title: row.title,
    })
  );

  await db.transaction(async (tx) => {
    await tx
      .update(table)
      .set({ conversationId: id })
      .where(eq(table.id, row.id));

    await moveRun(tx, run, id);
  });

  await project(id);
}

function reasonFor(error: unknown) {
  return error instanceof HTTPException
    ? error.message
    : 'Something went wrong';
}

function inTurn<T>(id: number | null, run: () => Promise<T>) {
  return inOrder(`task ${id}`, run);
}

export function runTask(
  { id }: Pick<Row, 'id'>,
  { dueAt, key = crypto.randomUUID() }: Run = {}
) {
  return inTurn(id, async () => {
    const [row] = await db.select().from(table).where(eq(table.id, id));

    if (!row) {
      return;
    }

    if (dueAt && row.nextRunAt?.getTime() !== dueAt.getTime()) {
      return;
    }

    const due = dueAt !== undefined;

    const requestId = runRequest(id, dueAt?.getTime() ?? key);

    const run = await startRun(row, { due, requestId });

    if (await wasSent(run)) {
      return;
    }

    try {
      await sendRun(row, { due, id: run.id, requestId });
    } catch (error) {
      await skipRun(run.id, reasonFor(error));

      throw error;
    }
  });
}

export async function runNow(ownerId: string, id: number, key: string) {
  const owned = and(eq(table.id, id), eq(table.ownerId, ownerId));

  const [row] = await db.select().from(table).where(owned);

  if (!row) {
    return undefined;
  }

  await runTask(row, { key });

  const [updated] = await db
    .update(table)
    .set({ lastError: null, lastRunAt: new Date() })
    .where(owned)
    .returning();

  return updated && toTask(updated);
}

async function runDue(row: Row, now: Date) {
  const { nextRunAt: dueAt, ownerId } = row;

  if (!dueAt) {
    return;
  }

  if (!(await policy(ownerId)).active) {
    await transitionTask(row, { kind: 'skip' }, now);
    return;
  }

  const finish = (lastError: string | null) =>
    transitionTask(row, { dueAt, kind: 'ran', lastError }, now);

  try {
    await runTask(row, { dueAt });
  } catch (error) {
    if (!(error instanceof HTTPException)) {
      report(error);

      const since =
        (await firstTry(runRequest(row.id, dueAt.getTime()))) ?? dueAt;

      if (Date.now() - since.getTime() < RETRY_MS) {
        return;
      }
    }

    await finish(reasonFor(error));

    return;
  }

  await finish(null);
}

export async function runDueTasks(now = new Date()) {
  const due = await db
    .select()
    .from(table)
    .where(and(eq(table.enabled, true), lte(table.nextRunAt, now)));

  for (const row of due) {
    await runDue(row, now).catch(report);
  }
}

async function giveUpOld(before: Date) {
  for (const { id, taskId } of await openRuns(before)) {
    await inTurn(taskId, () => giveUpUnsent(id)).catch(report);
  }
}

export function startScheduler() {
  const cleared = giveUpOld(new Date()).catch(report);

  return every(
    POLL_MS,
    async () => {
      await cleared;
      await runDueTasks();
    },
    { immediately: true }
  );
}
