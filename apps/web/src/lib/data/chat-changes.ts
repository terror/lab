import { undoToast } from '@/lib/feel/notify';
import { useCurrentPath } from '@/lib/location';
import type { ComputerPlace } from '@lab/protocol/details';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';

import { renameKey } from './chat-title';
import { call, client } from './client';
import { conversationsQueryKey } from './conversations';
import { invalidateAll } from './mutations';
import { projectsQueryOptions } from './projects';
import { trashedQueryKeys, useUndoTrash } from './trash';

async function updateConversation(
  id: number,
  json: {
    aside?: false;
    computer?: ComputerPlace;
    pinned?: boolean;
    projectId?: number | null;
    title?: string;
  }
) {
  await call(
    client.conversations[':id'].$patch({ param: { id: String(id) }, json })
  );
}

async function deleteConversation(id: number) {
  await call(
    client.conversations[':id'].$delete({ param: { id: String(id) } })
  );
}

export function usePinChat(
  { id, pinned }: { id: number; pinned: boolean },
  onListed: () => void
) {
  const queryClient = useQueryClient();

  const pin = useMutation({
    mutationFn: (next: boolean) => updateConversation(id, { pinned: next }),
    onSettled: async () => {
      await invalidateAll(queryClient, [conversationsQueryKey]);
      onListed();
    },
    scope: { id: `chat:${id}` },
  });

  return {
    pin: pin.mutate,
    pinned: pin.isPending ? pin.variables : pinned,
  };
}

export function useChatComputer(id: number, computer: ComputerPlace) {
  const queryClient = useQueryClient();

  const change = useMutation({
    mutationFn: (next: ComputerPlace) =>
      updateConversation(id, { computer: next }),
    onSettled: () => invalidateAll(queryClient, [conversationsQueryKey]),
    scope: { id: `composer:${id}` },
  });

  return {
    onChange: change.mutate,
    value: change.isPending ? change.variables : computer,
  };
}

export function useRenameChat(id: number) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationKey: renameKey(id),
    mutationFn: (title: string) => updateConversation(id, { title }),
    onSettled: () => invalidateAll(queryClient, [conversationsQueryKey]),
    scope: { id: `chat:${id}` },
  });
}

export function useMoveChat(id: number, onListed: () => void) {
  const queryClient = useQueryClient();

  const move = useMutation({
    mutationFn: ({ to }: { from: number | null; to: number | null }) =>
      updateConversation(id, { projectId: to }),
    onSettled: async () => {
      await invalidateAll(queryClient, [conversationsQueryKey]);
      onListed();
      await invalidateAll(queryClient, [projectsQueryOptions.queryKey]);
    },
    onSuccess: (_, { from, to }) => {
      const name = queryClient
        .getQueryData(projectsQueryOptions.queryKey)
        ?.projects.find((project) => project.id === to)?.name;

      undoToast(name ? `Moved to ${name}.` : 'Removed from project.', () =>
        move.mutate({ from: to, to: from })
      );
    },
  });

  return move;
}

export function useKeepChat(id: number) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const currentPath = useCurrentPath();

  return useMutation({
    mutationFn: () => updateConversation(id, { aside: false }),
    onMutate: currentPath,
    onSuccess: async (_data, _variables, from) => {
      if (currentPath() === from) {
        await navigate({ params: { id }, to: '/c/$id' });
      }

      await invalidateAll(queryClient, [conversationsQueryKey]);
    },
  });
}

export function useDeleteChat(id: number) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const currentPath = useCurrentPath();
  const undo = useUndoTrash();

  return useMutation({
    mutationFn: () => deleteConversation(id),
    onSuccess: async () => {
      const viewing = currentPath() === `/c/${id}`;

      undoToast('Chat moved to Trash.', () =>
        undo({ id, kind: 'conversation' }, async () => {
          if (viewing) {
            await navigate({ params: { id }, to: '/c/$id' });
          }
        })
      );

      if (viewing) {
        await navigate({ to: '/' });
      }

      await invalidateAll(queryClient, trashedQueryKeys);
    },
  });
}
