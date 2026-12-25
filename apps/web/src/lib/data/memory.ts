import { queryOptions, useQuery } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';

import { call, client } from './client';
import { useRefreshMutation } from './mutations';
import { projectsQueryOptions } from './projects';
import { undoToast } from './undo';

export type MemoryState = InferResponseType<typeof client.memory.$get, 200>;

export type SavedMemory = MemoryState['memories'][number];

export const memoryQueryOptions = queryOptions({
  queryKey: ['memory'],
  queryFn: ({ signal }) =>
    call(client.memory.$get(undefined, { init: { signal } })),
});

export function useProjectMemories(projectId: number) {
  return useQuery({
    ...memoryQueryOptions,
    select: ({ memories }) =>
      memories.filter(({ project }) => project?.id === projectId),
  });
}

export function updateMemory(json: {
  instructions?: string;
  referenceChats?: boolean;
}) {
  return call(client.memory.$patch({ json }));
}

export function addMemory(json: {
  chatId?: number;
  details?: string;
  projectId?: number;
  text: string;
}) {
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
  inlineError = false,
  onSaved?: (value: T) => void
) {
  return useRefreshMutation(mutationFn, {
    inlineError,
    invalidate: [projectsQueryOptions.queryKey],
    onSuccess: (_, _queryClient, value) => onSaved?.(value),
    set: memoryQueryOptions.queryKey,
  });
}

export function useForgetMemory() {
  const restore = useMemoryUpdate(addMemory);

  return useRefreshMutation(
    ({ id }: SavedMemory) =>
      call(client.memory[':id'].$delete({ param: { id } })),
    {
      invalidate: [projectsQueryOptions.queryKey],
      onSuccess: (_, _queryClient, { chat, details, project, text }) =>
        undoToast('Memory forgotten.', () =>
          restore.mutate({
            chatId: chat?.id,
            details,
            projectId: project?.id,
            text,
          })
        ),
      set: memoryQueryOptions.queryKey,
    }
  );
}
