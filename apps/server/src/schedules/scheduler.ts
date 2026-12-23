import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { schema } from '@lab/db';
import { and, eq, lte } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';

import { createChat } from '../chats/actions';
import { submitMessage } from '../chats/messages';
import { db } from '../core/db';
import { harness } from '../core/harness';
import { policy } from '../core/policy';
import { report } from '../core/report';
import { defaultModel, modelChange } from '../models/models';
import { nextRun } from './service';

const table = schema.scheduledTask;

type Row = typeof table.$inferSelect;

const POLL_MS = 30_000;

export async function runTask(row: Row) {
  const draft = { attachments: [], content: row.prompt };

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

async function attempt(row: Row) {
  try {
    await runTask(row);

    return null;
  } catch (error) {
    if (error instanceof HTTPException) {
      return error.message;
    }

    report(error);

    return 'Something went wrong';
  }
}

async function claim(row: Row, now: Date) {
  const [claimed] = await db
    .update(table)
    .set({
      lastRunAt: now,
      nextRunAt: nextRun(row.cron, row.timezone, now),
    })
    .where(
      and(
        eq(table.id, row.id),
        row.nextRunAt ? eq(table.nextRunAt, row.nextRunAt) : undefined
      )
    )
    .returning();

  return claimed;
}

export async function runDueTasks(now = new Date()) {
  const due = await db
    .select()
    .from(table)
    .where(and(eq(table.enabled, true), lte(table.nextRunAt, now)));

  for (const row of due) {
    if (!(await policy(row.ownerId)).active) {
      continue;
    }

    const claimed = await claim(row, now);

    if (claimed) {
      await db
        .update(table)
        .set({ lastError: await attempt(claimed) })
        .where(eq(table.id, claimed.id));
    }
  }
}

export function startScheduler() {
  const timer = setInterval(() => {
    void runDueTasks().catch(report);
  }, POLL_MS);

  void runDueTasks().catch(report);

  return () => clearInterval(timer);
}
