import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { type ConversationId, LiveDoc } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import type { ScheduledTask } from '@lab/harness';
import { Cron } from 'croner';
import { and, asc, eq, getTableColumns, isNull, lte } from 'drizzle-orm';

import { latestMessage, messageData } from '../chats/message-entry';
import { db } from '../core/db';
import { harness } from '../core/harness';
import { toConversationId } from '../core/ids';
import { requireOwner } from '../core/records';
import { type RunEnding, messageEnding } from '../schemas';

const table = schema.scheduledTask;

type Row = typeof table.$inferSelect;

type ScheduleInput = Pick<
  ScheduledTask,
  'cron' | 'description' | 'prompt' | 'timezone' | 'title'
>;

export type ScheduleUpdate =
  | { kind: 'invalid'; message: string }
  | { kind: 'missing' }
  | { kind: 'updated'; task: ScheduledTask };

export function knownTimezone(timezone: string) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone }).format();

    return true;
  } catch {
    return false;
  }
}

export function cronError(cron: string, timezone: string) {
  if (!knownTimezone(timezone)) {
    return `Unknown timezone: ${timezone}`;
  }

  try {
    return new Cron(cron, { paused: true, timezone }).nextRun()
      ? undefined
      : 'Invalid schedule: it never runs.';
  } catch (error) {
    return `Invalid schedule: ${error instanceof Error ? error.message : String(error)}`;
  }
}

export function nextRun(cron: string, timezone: string, from: Date) {
  return new Cron(cron, { paused: true, timezone }).nextRun(from) ?? null;
}

export function toTask(row: Row): ScheduledTask {
  return {
    conversationId: row.conversationId,
    cron: row.cron,
    description: row.description,
    enabled: row.enabled,
    id: row.id,
    lastError: row.lastError,
    lastRunAt: row.lastRunAt?.toISOString() ?? null,
    nextRunAt: row.nextRunAt?.toISOString() ?? null,
    prompt: row.prompt,
    timezone: row.timezone,
    title: row.title,
  };
}

export async function listTasks(ownerId: string) {
  const rows = await db
    .select({
      ...getTableColumns(table),
      conversationId: schema.conversation.id,
    })
    .from(table)
    .leftJoin(
      schema.conversation,
      and(
        eq(schema.conversation.id, table.conversationId),
        isNull(schema.conversation.deletedAt)
      )
    )
    .where(eq(table.ownerId, ownerId))
    .orderBy(asc(table.createdAt));

  return rows.map(toTask);
}

const deliberate: readonly (RunEnding | undefined)[] = ['aborted', 'reset'];

export async function taskFailure({ conversationId, prompt }: ScheduledTask) {
  const conversation =
    conversationId === null
      ? undefined
      : await harness().conversation(
          toConversationId(conversationId),
          BACKGROUND_CONTEXT
        );

  const message = conversation && (await latestMessage(conversation));

  if (!message || messageData(message)?.text !== prompt) {
    return null;
  }

  const [live, { items }] = await Promise.all([
    harness().snapshot(LiveDoc, conversation.id, BACKGROUND_CONTEXT),
    conversation.entries({}, 1, undefined, BACKGROUND_CONTEXT),
  ]);

  const ending =
    live?.runFailure?.reason ?? messageEnding(items[0]?.model?.at(-1));

  return deliberate.includes(ending) ? null : (ending ?? null);
}

export async function updateTask(
  ownerId: string,
  id: number,
  change: Partial<ScheduleInput> & { enabled?: boolean }
): Promise<ScheduleUpdate> {
  const [current] = await db
    .select()
    .from(table)
    .where(and(eq(table.id, id), eq(table.ownerId, ownerId)));

  if (!current) {
    return { kind: 'missing' };
  }

  const next = { ...current, ...change };

  const invalid = cronError(next.cron, next.timezone);

  if (invalid) {
    return { kind: 'invalid', message: invalid };
  }

  const retimed =
    next.cron !== current.cron ||
    next.enabled !== current.enabled ||
    next.timezone !== current.timezone;

  const upcoming = next.enabled
    ? nextRun(next.cron, next.timezone, new Date())
    : null;

  const [row] = await db
    .update(table)
    .set({
      ...change,
      nextRunAt: retimed ? upcoming : table.nextRunAt,
    })
    .where(eq(table.id, id))
    .returning();

  return row ? { kind: 'updated', task: toTask(row) } : { kind: 'missing' };
}

export async function skipMissedRuns(ownerId: string) {
  const now = new Date();

  const missed = await db
    .select()
    .from(table)
    .where(and(eq(table.ownerId, ownerId), lte(table.nextRunAt, now)));

  for (const { cron, id, timezone } of missed) {
    await db
      .update(table)
      .set({ nextRunAt: nextRun(cron, timezone, now) })
      .where(eq(table.id, id));
  }
}

export async function deleteTask(ownerId: string, id: number) {
  const [row] = await db
    .delete(table)
    .where(and(eq(table.id, id), eq(table.ownerId, ownerId)))
    .returning();

  return row && toTask(row);
}

export async function createTask(
  conversationId: ConversationId,
  input: ScheduleInput
) {
  const ownerId = await requireOwner(conversationId);

  const [row] = await db
    .insert(table)
    .values({
      ...input,
      conversationId,
      nextRunAt: nextRun(input.cron, input.timezone, new Date()),
      ownerId,
    })
    .returning();

  if (!row) {
    throw new Error('Unable to schedule the task.');
  }

  return toTask(row);
}
