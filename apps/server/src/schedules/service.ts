import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { ConversationId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { assertNever } from '@lab/protocol/assert';
import type { ScheduledTask } from '@lab/protocol/details';
import { onceAt, scheduleWords } from '@lab/protocol/schedules';
import { Cron } from 'croner';
import {
  and,
  asc,
  eq,
  getTableColumns,
  inArray,
  isNotNull,
  lte,
} from 'drizzle-orm';

import type { By } from '../actions/action';
import { keepChat } from '../chats/changes';
import { chatFailure } from '../chats/ending';
import { unreadColumn } from '../chats/unread';
import { db } from '../core/db';
import { harness } from '../core/harness';
import { toConversationId } from '../core/ids';
import { notTrashed } from '../core/records';
import { lineage } from '../transcript/lineage';
import { latestMessage, messageSchedule } from '../transcript/message-entry';
import type { SavedTask } from './answers';

const table = schema.scheduledTask;

type Row = typeof table.$inferSelect;

export type ScheduleInput = Omit<
  ScheduledTask,
  | 'agent'
  | 'conversationId'
  | 'enabled'
  | 'id'
  | 'lastError'
  | 'lastRunAt'
  | 'nextRunAt'
>;

export type ScheduleChange = Partial<ScheduleInput> & { enabled?: boolean };

type Transition =
  | { change: ScheduleChange; kind: 'edit' }
  | { dueAt: Date; kind: 'ran'; lastError: string | null }
  | { kind: 'skip' };

type Outcome =
  | { change: Partial<Row>; kind: 'changed' }
  | { kind: 'invalid'; message: string }
  | { kind: 'unchanged' };

export type ScheduleUpdate =
  | { kind: 'invalid'; message: string }
  | { kind: 'missing' }
  | { kind: 'updated'; task: SavedTask };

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

  const once = onceAt(cron);

  if (!once && /^\s*\d{4}-/.test(cron)) {
    return 'Invalid schedule: write a one-time run as 2027-01-31T09:00, without an offset.';
  }

  try {
    if (new Cron(cron, { mode: '5-part', paused: true, timezone }).nextRun()) {
      return undefined;
    }

    return once
      ? 'Pick a time that hasn’t passed yet'
      : 'Invalid schedule: it never runs.';
  } catch (error) {
    return `Invalid schedule: ${error instanceof Error ? error.message : String(error)}`;
  }
}

function nextRun(
  { cron, enabled, timezone }: Pick<Row, 'cron' | 'enabled' | 'timezone'>,
  from: Date
) {
  if (!enabled) {
    return null;
  }

  return new Cron(cron, { paused: true, timezone }).nextRun(from) ?? null;
}

export function toTask(row: Row): SavedTask {
  return {
    agent: row.agent,
    computer: row.computer,
    conversationId: row.conversationId,
    cron: row.cron,
    description: row.description,
    enabled: row.enabled,
    id: row.id,
    lastError: row.lastError,
    lastRunAt: row.lastRunAt?.toISOString() ?? null,
    nextRunAt: row.nextRunAt?.toISOString() ?? null,
    prompt: row.prompt,
    quiet: row.quiet,
    timezone: row.timezone,
    title: row.title,
  } satisfies Record<Exclude<keyof Row, 'createdAt' | 'ownerId'>, unknown>;
}

function selectTasks() {
  return db
    .select({
      ...getTableColumns(table),
      conversationId: schema.conversation.id,
    })
    .from(table)
    .leftJoin(
      schema.conversation,
      and(eq(schema.conversation.id, table.conversationId), notTrashed)
    );
}

export async function listTasks(ownerId: string) {
  const rows = await selectTasks()
    .where(eq(table.ownerId, ownerId))
    .orderBy(asc(table.createdAt));

  return rows.map(toTask);
}

export async function findTask(ownerId: string, id: number) {
  const [row] = await selectTasks().where(
    and(eq(table.ownerId, ownerId), eq(table.id, id))
  );

  return row && toTask(row);
}

export async function taskChats(ownerId: string) {
  const chat = schema.conversation;

  const rows = await db
    .select({
      deletedAt: chat.deletedAt,
      id: chat.id,
      taskId: table.id,
      unread: unreadColumn,
    })
    .from(table)
    .innerJoin(chat, eq(chat.id, table.conversationId))
    .where(eq(table.ownerId, ownerId));

  return new Map(rows.map(({ taskId, ...found }) => [taskId, found]));
}

export async function taskFailure({ conversationId, id }: ScheduledTask) {
  const conversation =
    conversationId === null
      ? undefined
      : await harness().conversation(
          toConversationId(conversationId),
          BACKGROUND_CONTEXT
        );

  const message = conversation && (await latestMessage(conversation));

  if (!message || messageSchedule(message)?.task !== id) {
    return null;
  }

  return chatFailure(conversation.id);
}

export function checkEdit(
  current: Pick<ScheduledTask, 'cron' | 'description' | 'enabled' | 'timezone'>,
  change: ScheduleChange
) {
  const next = { ...current, ...change };

  const rescheduled =
    next.cron !== current.cron || next.timezone !== current.timezone;

  const retimed = rescheduled || next.enabled !== current.enabled;

  const invalid =
    (rescheduled || (retimed && next.enabled)) &&
    cronError(next.cron, next.timezone);

  if (invalid) {
    return { kind: 'invalid' as const, message: invalid };
  }

  const description =
    change.description ??
    (rescheduled
      ? scheduleWords(next.cron, next.timezone)
      : current.description);

  return description === undefined
    ? {
        kind: 'invalid' as const,
        message: 'Pass a description of the new schedule too.',
      }
    : { description, kind: 'valid' as const, next, retimed };
}

function transitioned(
  current: Row,
  transition: Transition,
  now: Date
): Outcome {
  switch (transition.kind) {
    case 'edit': {
      const edit = checkEdit(current, transition.change);

      if (edit.kind === 'invalid') {
        return edit;
      }

      const { description, next, retimed } = edit;

      return {
        change: {
          ...transition.change,
          description,
          nextRunAt: retimed ? nextRun(next, now) : current.nextRunAt,
        },
        kind: 'changed',
      };
    }
    case 'ran': {
      const { dueAt, lastError } = transition;

      if (current.nextRunAt?.getTime() !== dueAt.getTime()) {
        return { kind: 'unchanged' };
      }

      return {
        change: { lastError, lastRunAt: now, nextRunAt: nextRun(current, now) },
        kind: 'changed',
      };
    }
    case 'skip':
      if (current.nextRunAt === null || current.nextRunAt > now) {
        return { kind: 'unchanged' };
      }

      return { change: { nextRunAt: nextRun(current, now) }, kind: 'changed' };
    default:
      return assertNever(transition);
  }
}

export async function transitionTask(
  { id, ownerId }: Pick<Row, 'id' | 'ownerId'>,
  transition: Transition,
  now: Date
): Promise<ScheduleUpdate> {
  return db.transaction(async (tx) => {
    const [current] = await tx
      .select()
      .from(table)
      .where(and(eq(table.id, id), eq(table.ownerId, ownerId)))
      .for('update');

    if (!current) {
      return { kind: 'missing' };
    }

    const outcome = transitioned(current, transition, now);

    switch (outcome.kind) {
      case 'changed': {
        const { change } = outcome;

        await tx.update(table).set(change).where(eq(table.id, id));

        return { kind: 'updated', task: toTask({ ...current, ...change }) };
      }
      case 'invalid':
        return outcome;
      case 'unchanged':
        return { kind: 'updated', task: toTask(current) };
      default:
        return assertNever(outcome);
    }
  });
}

export function updateTask(
  ownerId: string,
  id: number,
  change: ScheduleChange
) {
  return transitionTask({ id, ownerId }, { change, kind: 'edit' }, new Date());
}

export async function skipMissedRuns(ownerId: string) {
  const now = new Date();

  const missed = await db
    .select({ id: table.id, ownerId: table.ownerId })
    .from(table)
    .where(and(eq(table.ownerId, ownerId), lte(table.nextRunAt, now)));

  for (const task of missed) {
    await transitionTask(task, { kind: 'skip' }, now);
  }
}

export async function deleteTask(ownerId: string, id: number) {
  const [row] = await db
    .delete(table)
    .where(and(eq(table.id, id), eq(table.ownerId, ownerId)))
    .returning();

  return row && toTask(row);
}

// A branch of an agent's chat holds what the agent wrote too.
async function chatAgent(id: ConversationId) {
  const chat = schema.conversation;

  const ids = (await lineage(id)).map((segment) => segment.id);

  const [started] = await db
    .select({ agent: chat.agent })
    .from(chat)
    .where(and(inArray(chat.id, ids), isNotNull(chat.agent)))
    .limit(1);

  return started?.agent;
}

export async function createTask(
  { agent, chatId, ownerId }: Omit<By, 'key'>,
  input: ScheduleInput
) {
  // Lab may make one in a chat an agent started, and that has limits too.
  const maker = agent ?? (chatId && (await chatAgent(chatId)));

  const [row] = await db.transaction(async (tx) => {
    if (chatId !== undefined) {
      await keepChat(chatId, tx);
    }

    return tx
      .insert(table)
      .values({
        ...input,
        agent: maker,
        conversationId: chatId,
        nextRunAt: nextRun({ ...input, enabled: true }, new Date()),
        ownerId,
      })
      .returning();
  });

  if (!row) {
    throw new Error('Unable to schedule the task.');
  }

  return toTask(row);
}
