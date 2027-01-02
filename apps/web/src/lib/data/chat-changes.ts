import { useCurrentPath } from '@/lib/location';
import type { ComputerPlace } from '@lab/protocol/details';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';

import { readConversation, unreadConversation } from './chat-requests';
import { renameKey } from './chat-title';
import { call, client } from './client';
import { chatKeys } from './conversations';
import { invalidateAll, useRefreshMutation } from './mutations';
import { movedToast, projectsQueryOptions } from './projects';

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

export function usePinChat(
  { id, pinned }: { id: number; pinned: boolean },
  onListed: () => void
) {
  const queryClient = useQueryClient();

  const pin = useMutation({
    mutationFn: (next: boolean) => updateConversation(id, { pinned: next }),
    onSettled: async () => {
      await invalidateAll(queryClient, [chatKeys.all]);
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
  const change = useRefreshMutation(
    (next: ComputerPlace) => updateConversation(id, { computer: next }),
    { invalidate: [chatKeys.all], scope: `composer:${id}` }
  );

  return {
    onChange: change.mutate,
    value: change.isPending ? change.variables : computer,
  };
}

export function useRenameChat(id: number) {
  return useRefreshMutation(
    (title: string) => updateConversation(id, { title }),
    {
      invalidate: [chatKeys.all],
      mutationKey: renameKey(id),
      scope: `chat:${id}`,
    }
  );
}

export function useMarkChat(id: number) {
  return useRefreshMutation(
    (read: boolean) => (read ? readConversation(id) : unreadConversation(id)),
    { invalidate: [chatKeys.lists], scope: `chat:${id}` }
  );
}

export function useMoveChat(id: number, onListed: () => void) {
  const queryClient = useQueryClient();

  const move = useMutation({
    mutationFn: ({ to }: { from: number | null; to: number | null }) =>
      updateConversation(id, { projectId: to }),
    onSettled: async () => {
      await invalidateAll(queryClient, [chatKeys.all]);
      onListed();
      await invalidateAll(queryClient, [projectsQueryOptions.queryKey]);
    },
    onSuccess: (_, { from, to }) => {
      movedToast(queryClient, to, () => move.mutate({ from: to, to: from }));
    },
    scope: { id: `chat:${id}` },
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

      await invalidateAll(queryClient, [chatKeys.all]);
    },
  });
}
