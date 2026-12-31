import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { ConversationId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import type { ComputerPlace } from '@lab/protocol/details';
import { and, eq, isNull } from 'drizzle-orm';

import { db } from '../core/db';
import { harness } from '../core/harness';
import { requireChat } from '../core/records';
import { workspaceOf } from '../core/workspaces';
import { latestMessage, messageSchedule } from '../transcript/message-entry';
import { computersOf } from './chat-computer';

const chat = schema.conversation;

const task = schema.scheduledTask;

export async function chatPlace(id: ConversationId) {
  const [row] = await db
    .select({ computer: chat.computer })
    .from(chat)
    .where(eq(chat.id, id));

  return row?.computer ?? undefined;
}

export async function setChatPlace(
  id: ConversationId,
  computer: ComputerPlace
) {
  await db.update(chat).set({ computer }).where(eq(chat.id, id));
}

async function scheduledTask(id: ConversationId) {
  const conversation = await harness().conversation(id, BACKGROUND_CONTEXT);

  const message = conversation && (await latestMessage(conversation));

  return message && messageSchedule(message)?.task;
}

async function taskPlace(id: number) {
  const [row] = await db
    .select({ computer: task.computer })
    .from(task)
    .where(eq(task.id, id));

  return row?.computer ?? undefined;
}

export async function placeOf(conversationId: ConversationId) {
  const { id, ownerId } = await requireChat(conversationId);

  const taskId = await scheduledTask(id);

  const scheduled = taskId !== undefined;

  const chosen = scheduled ? await taskPlace(taskId) : await chatPlace(id);

  if (chosen) {
    return { place: chosen, scheduled };
  }

  const { cloud, mac } = await computersOf(await workspaceOf(id), ownerId);

  const place: ComputerPlace = mac && !cloud ? 'mac' : 'cloud';

  if (!scheduled && (cloud || mac)) {
    await db
      .update(chat)
      .set({ computer: place })
      .where(and(eq(chat.id, id), isNull(chat.computer)));
  }

  return { place, scheduled };
}
