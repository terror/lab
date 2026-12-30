import { schema } from '@lab/db';
import type { MemoryState } from '@lab/harness';
import { MEMORY_DETAILS_LENGTH, MEMORY_LIMIT } from '@lab/protocol/lengths';
import { and, inArray } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';

import { db } from '../core/db';
import { toConversationId } from '../core/ids';
import { liveChatsOf } from '../core/records';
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
    .where(and(inArray(table.id, ids), liveChatsOf(ownerId)));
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

function takeMerge(state: MemoryState, id: string) {
  const merges = state.tidied?.merges ?? [];

  const index = merges.findIndex((merge) => merge.id === id);

  return index < 0 ? undefined : merges.splice(index, 1)[0];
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

  const rewritten =
    (text !== undefined && text !== memory.text) ||
    (details !== undefined && details !== (memory.details ?? ''));

  if (rewritten) {
    takeMerge(state, id);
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

  delete memory.stale;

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

  const merged = takeMerge(state, id);

  return (
    removed && {
      memory: { ...removed },
      ...(merged && { from: merged.from.map((memory) => ({ ...memory })) }),
    }
  );
}

export function restoreMemory(
  state: MemoryState,
  { from, memory }: { from?: Memory[]; memory: Memory }
) {
  if (state.memories.some(({ id }) => id === memory.id)) {
    return true;
  }

  if (!addMemory(state, memory)) {
    return false;
  }

  if (from) {
    state.tidied ??= { at: 0, merges: [] };
    state.tidied.merges.push({ from, id: memory.id });
  }

  return true;
}

export type TidyPlan = {
  merge: { ids: string[]; text: string }[];
  stale: string[];
};

export function changedAt({ createdAt, updatedAt }: Memory) {
  return updatedAt ?? createdAt;
}

function mergeMemories(from: readonly Memory[], text: string) {
  const [newest] = from.toSorted((a, b) => changedAt(b) - changedAt(a));

  const details = from.flatMap((memory) => memory.details ?? []).join('\n\n');

  if (
    !newest ||
    from.length < 2 ||
    from.some(
      ({ apart, projectId }) => apart || projectId !== newest.projectId
    ) ||
    details.length > MEMORY_DETAILS_LENGTH
  ) {
    return undefined;
  }

  return {
    createdAt: Math.min(...from.map(({ createdAt }) => createdAt)),
    id: randomUUID().slice(0, 8),
    text,
    updatedAt: changedAt(newest),
    ...(details && { details }),
    ...(newest.chatId !== undefined && { chatId: newest.chatId }),
    ...(newest.projectId !== undefined && { projectId: newest.projectId }),
  };
}

export function tidyMemories(
  state: MemoryState,
  {
    now,
    plan,
    seen,
  }: { now: number; plan: TidyPlan; seen: ReadonlyMap<string, number> }
) {
  const unchanged = (id: string) =>
    state.memories.find(
      (memory) => memory.id === id && seen.get(id) === changedAt(memory)
    ) ?? [];

  const merges = plan.merge.flatMap(({ ids, text }) => {
    const unique = [...new Set(ids)];

    const from = unique.flatMap(unchanged).map((memory) => ({ ...memory }));

    const merged =
      from.length === unique.length ? mergeMemories(from, text) : undefined;

    if (!merged) {
      return [];
    }

    for (const id of unique) {
      removeMemory(state, id);
    }

    state.memories.push(merged);

    return { from, id: merged.id };
  });

  for (const memory of plan.stale.flatMap(unchanged)) {
    memory.stale = true;
  }

  if (merges.length > 0 || !state.tidied) {
    state.tidied = { at: now, merges };
  } else {
    state.tidied.at = now;
  }
}

export function listMerges({ memories, tidied }: MemoryState) {
  return (tidied?.merges ?? []).flatMap(({ from, id }) => {
    const merged = memories.find((memory) => memory.id === id);

    return merged
      ? { from: from.map(({ text }) => text), id, text: merged.text }
      : [];
  });
}

export function keepMerges(state: MemoryState) {
  if (state.tidied) {
    state.tidied.merges = [];
  }
}

export function undoMerges(state: MemoryState, now: number) {
  const merges = (state.tidied?.merges ?? []).map(({ from, id }) => ({
    from: from.map((memory) => ({ ...memory, apart: true })),
    id,
  }));

  for (const { from, id } of merges) {
    removeMemory(state, id);

    state.memories.push(...from);
  }

  state.tidied = { at: now, merges: [] };
}
