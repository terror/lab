import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { schema } from '@lab/db';
import { and, eq, lte } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';

import { createChat } from '../chats/actions';
import { chatState } from '../chats/listing';
import { submitMessage } from '../chats/messages';
import { db } from '../core/db';
import { harness } from '../core/harness';
import { policy } from '../core/policy';
import { serial } from '../core/records';
import { report } from '../core/report';
import { defaultModel, modelChange } from '../models/models';
import { project } from '../pipelines/projections';
import { moveRun, runRequest, skipRun, startRun } from './runs';
import { transitionTask } from './service';

const table = schema.scheduledTask;

type Row = typeof table.$inferSelect;

const POLL_MS = 30_000;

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
  if (due && (await waiting(row))) {
    throw new HTTPException(409, {
      message: 'Skipped because the last run is still waiting',
    });
  }

  const draft = {
    attachments: [],
    content: row.prompt,
    requestId,
    scheduled: { run, task: row.id },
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
    await submitMessage(conversation, draft);
    return;
  }

  const chosen = await defaultModel();

  if (!chosen) {
    throw new HTTPException(400, {
      message: 'Add a provider in settings to start chatting',
    });
  }

  const id = await createChat(row.ownerId, {
    change: modelChange(chosen.model, chosen.thinkingLevel),
    draft,
    title: row.title,
  });

  await db
    .update(table)
    .set({ conversationId: id })
    .where(eq(table.id, row.id));

  await moveRun(run, id);
  await project(id);
}

function reasonFor(error: unknown) {
  return error instanceof HTTPException
    ? error.message
    : 'Something went wrong';
}

export async function runTask(row: Row, dueAt?: Date) {
  const due = dueAt !== undefined;

  const requestId = runRequest(row.id, dueAt?.getTime() ?? crypto.randomUUID());

  const { id } = await startRun(row, { due, requestId });

  try {
    await sendRun(row, { due, id, requestId });
  } catch (error) {
    await skipRun(id, reasonFor(error));

    throw error;
  }
}

async function attempt(row: Row, dueAt: Date) {
  try {
    await runTask(row, dueAt);

    return null;
  } catch (error) {
    if (!(error instanceof HTTPException)) {
      report(error);
    }

    return reasonFor(error);
  }
}

async function runDue(now: Date) {
  const due = await db
    .select()
    .from(table)
    .where(and(eq(table.enabled, true), lte(table.nextRunAt, now)));

  for (const row of due) {
    if (!row.nextRunAt || !(await policy(row.ownerId)).active) {
      continue;
    }

    const lastError = await attempt(row, row.nextRunAt);

    await transitionTask(
      row,
      { dueAt: row.nextRunAt, kind: 'ran', lastError },
      now
    );
  }
}

const queue = serial();

export function runDueTasks(now = new Date()) {
  queue.run(() => runDue(now));

  return queue.flush();
}

export function startScheduler() {
  const timer = setInterval(() => void runDueTasks(), POLL_MS);

  void runDueTasks();

  return () => {
    clearInterval(timer);

    return queue.flush();
  };
}
