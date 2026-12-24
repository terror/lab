import { schema } from '@lab/db';
import type { MemoryState } from '@lab/harness';
import { and, eq, inArray, isNull } from 'drizzle-orm';

import { db } from '../core/db';
import { toConversationId } from '../core/ids';
import { MEMORY_LIMIT } from '../lengths';

type Memory = MemoryState['memories'][number];

const table = schema.conversation;

export async function withChats(ownerId: string, memories: readonly Memory[]) {
  const ids = memories.flatMap(({ chatId }) =>
    chatId === undefined ? [] : [toConversationId(chatId)]
  );

  const chats = await db
    .select({ id: table.id, title: table.title })
    .from(table)
    .where(
      and(
        inArray(table.id, ids),
        eq(table.ownerId, ownerId),
        isNull(table.deletedAt)
      )
    );

  return memories.map(({ chatId, ...memory }) => ({
    ...memory,
    chat: chats.find(({ id }) => id === chatId) ?? null,
  }));
}

export function addMemory(state: MemoryState, memory: Memory) {
  if (state.memories.some(({ id }) => id === memory.id)) {
    return true;
  }

  if (state.memories.length >= MEMORY_LIMIT) {
    return false;
  }

  state.memories.push(memory);

  return true;
}

export function editMemory(
  state: MemoryState,
  {
    chatId,
    id,
    now,
    text,
  }: { chatId?: number; id: string; now: number; text: string }
) {
  const memory = state.memories.find((entry) => entry.id === id);

  if (!memory) {
    return false;
  }

  if (chatId !== undefined) {
    memory.chatId = chatId;
  }

  memory.text = text;
  memory.updatedAt = now;

  return true;
}

export function removeMemory(state: MemoryState, id: string) {
  const index = state.memories.findIndex((memory) => memory.id === id);

  const removed = index < 0 ? undefined : state.memories.splice(index, 1)[0];

  return removed && { ...removed };
}
