import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { InboxDoc } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { and, eq, lte } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';

import { createChat } from '../chats/actions';
import { submitMessage } from '../chats/messages';
import { db } from '../core/db';
import { harness } from '../core/harness';
import { policy } from '../core/policy';
import { serial } from '../core/records';
import { report } from '../core/report';
import { defaultModel, modelChange } from '../models/models';
import { nextRun } from './service';

const table = schema.scheduledTask;

type Row = typeof table.$inferSelect;

const POLL_MS = 30_000;

export async function runTask(row: Row, requestId?: string) {
  const draft = { attachments: [], content: row.prompt, requestId };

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
}

async function queued({ conversationId }: Row) {
  const inbox =
    conversationId === null
      ? undefined
      : await harness().snapshot(InboxDoc, conversationId, BACKGROUND_CONTEXT);

  return inbox?.items.some(({ mode }) => mode !== 'write') === true;
}

async function attempt(row: Row, requestId: string) {
  try {
    if (await queued(row)) {
      return 'Skipped because the last run is still waiting';
    }

    await runTask(row, requestId);

    return null;
  } catch (error) {
    if (error instanceof HTTPException) {
      return error.message;
    }

    report(error);

    return 'Something went wrong';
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

    const lastError = await attempt(
      row,
      `schedule:${row.id}:${row.nextRunAt.getTime()}`
    );

    await db
      .update(table)
      .set({
        lastError,
        lastRunAt: now,
        nextRunAt: nextRun(row.cron, row.timezone, now),
      })
      .where(and(eq(table.id, row.id), eq(table.nextRunAt, row.nextRunAt)));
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
