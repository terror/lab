import { undoToast } from '@/lib/feel/notify';
import { queryOptions, useQuery } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';

import { call, client } from './client';
import { useRefreshMutation } from './mutations';
import { projectsQueryOptions } from './projects';

export type MemoryState = InferResponseType<typeof client.memory.$get, 200>;

export type SavedMemory = MemoryState['memories'][number];

type Forgotten = InferResponseType<
  (typeof client.memory)[':id']['$delete'],
  200
>['forgotten'];

export const memoryQueryOptions = queryOptions({
  queryKey: ['memory'],
  queryFn: ({ signal }) =>
    call(client.memory.$get(undefined, { init: { signal } })),
});

export function changedAt({
  createdAt,
  updatedAt,
}: Pick<SavedMemory, 'createdAt' | 'updatedAt'>) {
  return updatedAt ?? createdAt;
}

export function newestFirst(memories: readonly SavedMemory[]) {
  return memories.toSorted((a, b) => changedAt(b) - changedAt(a));
}

export function useProjectMemories(projectId: number) {
  return useQuery({
    ...memoryQueryOptions,
    select: ({ memories }) =>
      newestFirst(memories.filter(({ project }) => project?.id === projectId)),
  });
}

export function updateMemory(json: {
  instructions?: string;
  referenceChats?: boolean;
}) {
  return call(client.memory.$patch({ json }));
}

export function addMemory(json: { details?: string; text: string }) {
  return call(client.memory.$post({ json }));
}

export function editMemory({
  id,
  ...json
}: {
  details: string;
  id: string;
  text: string;
}) {
  return call(client.memory[':id'].$patch({ json, param: { id } }));
}

export function keepMerges() {
  return call(client.memory.merges.$delete());
}

export function undoMerges() {
  return call(client.memory.merges.undo.$post());
}

export function useMemoryUpdate<T>(
  mutationFn: (value: T) => Promise<MemoryState>,
  onSaved?: (value: T) => void
) {
  return useRefreshMutation(mutationFn, {
    invalidate: [projectsQueryOptions.queryKey],
    onSuccess: (_, _queryClient, value) => onSaved?.(value),
    set: memoryQueryOptions.queryKey,
  });
}

export function useForgetMemory() {
  const restore = useMemoryUpdate((json: Forgotten) =>
    call(client.memory.restore.$post({ json }))
  );

  return useMemoryUpdate(async ({ id }: SavedMemory) => {
    const { forgotten, ...state } = await call(
      client.memory[':id'].$delete({ param: { id } })
    );

    undoToast('Memory forgotten.', () => restore.mutate(forgotten));

    return state;
  });
}
