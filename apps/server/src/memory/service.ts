import type { MemoryState } from '@lab/harness';

import { MEMORY_LIMIT } from '../lengths';

export function addMemory(
  state: MemoryState,
  memory: MemoryState['memories'][number]
) {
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
  { id, now, text }: { id: string; now: number; text: string }
) {
  const memory = state.memories.find((entry) => entry.id === id);

  if (!memory) {
    return false;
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
