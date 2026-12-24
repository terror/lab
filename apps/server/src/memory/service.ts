import { schema } from '@lab/db';
import type { MemoryState } from '@lab/harness';
import { and, eq, inArray, isNull } from 'drizzle-orm';

import { db } from '../core/db';
import { toConversationId } from '../core/ids';
import { MEMORY_LIMIT } from '../lengths';
import { listProjects } from '../projects/service';

type Memory = MemoryState['memories'][number];

async function chatsOf(ownerId: string, memories: readonly Memory[]) {
  const table = schema.conversation;

  const ids = memories.flatMap(({ chatId }) =>
    chatId === undefined ? [] : [toConversationId(chatId)]
  );

  return db
    .select({ id: table.id, title: table.title })
    .from(table)
    .where(
      and(
        inArray(table.id, ids),
        eq(table.ownerId, ownerId),
        isNull(table.deletedAt)
      )
    );
}

export async function listMemories(
  ownerId: string,
  memories: readonly Memory[]
) {
  const [chats, projects] = await Promise.all([
    chatsOf(ownerId, memories),
    listProjects(ownerId),
  ]);

  return memories.flatMap(({ chatId, projectId, ...memory }) => {
    const project = projects.find(({ id }) => id === projectId);

    if (projectId !== undefined && !project) {
      return [];
    }

    return {
      ...memory,
      chat: chats.find(({ id }) => id === chatId) ?? null,
      project: project ? { id: project.id, name: project.name } : null,
    };
  });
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
    details,
    id,
    now,
    text,
  }: {
    chatId?: number;
    details?: string;
    id: string;
    now: number;
    text?: string;
  }
) {
  const memory = state.memories.find((entry) => entry.id === id);

  if (!memory) {
    return false;
  }

  if (chatId !== undefined) {
    memory.chatId = chatId;
  }

  if (details) {
    memory.details = details;
  } else if (details !== undefined) {
    delete memory.details;
  }

  if (text !== undefined) {
    memory.text = text;
  }

  memory.updatedAt = now;

  return true;
}

export function removeProjectMemories(state: MemoryState, projectId: number) {
  const ids = state.memories.flatMap((memory) =>
    memory.projectId === projectId ? [memory.id] : []
  );

  for (const id of ids) {
    removeMemory(state, id);
  }
}

export function removeMemory(state: MemoryState, id: string) {
  const index = state.memories.findIndex((memory) => memory.id === id);

  const removed = index < 0 ? undefined : state.memories.splice(index, 1)[0];

  return removed && { ...removed };
}
