import { notifyError } from '@/lib/feel/notify';
import { plural } from '@/lib/format';
import { useCurrentPath } from '@/lib/location';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';

import { updateConversation } from './chat-changes';
import { chatKeys } from './conversations';
import { invalidateAll } from './mutations';
import { movedToast, projectsQueryOptions } from './projects';
import { moveToTrash, trashedQueryKeys, useTrashedToast } from './trash';

export type GroupedChat = {
  id: number;
  pinned: boolean;
  projectId: number | null;
};

async function changeEach(
  chats: GroupedChat[],
  doing: string,
  change: (chat: GroupedChat) => Promise<void>
) {
  const results = await Promise.allSettled(chats.map(change));

  const settled = (status: 'fulfilled' | 'rejected') =>
    chats.filter((_, index) => results[index]?.status === status);

  const failed = settled('rejected');

  if (failed.length > 0) {
    notifyError(
      `Couldn’t ${doing} ${plural(failed.length, 'chat')}. Try again.`
    );
  }

  return { changed: settled('fulfilled'), failed };
}

export function useChatGroup(onDone: (failed: GroupedChat[]) => void) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const currentPath = useCurrentPath();
  const trashed = useTrashedToast();

  const refreshChats = () =>
    invalidateAll(queryClient, [chatKeys.all, projectsQueryOptions.queryKey]);

  const pin = useMutation({
    mutationFn: ({
      chats,
      pinned,
    }: {
      chats: GroupedChat[];
      pinned: boolean;
    }) =>
      changeEach(
        chats.filter((chat) => chat.pinned !== pinned),
        pinned ? 'pin' : 'unpin',
        ({ id }) => updateConversation(id, { pinned })
      ),
    onSuccess: async ({ failed }) => {
      await refreshChats();
      onDone(failed);
    },
  });

  const moveBack = useMutation({
    mutationFn: (chats: GroupedChat[]) =>
      changeEach(chats, 'move back', ({ id, projectId }) =>
        updateConversation(id, { projectId })
      ),
    onSettled: refreshChats,
  });

  const move = useMutation({
    mutationFn: ({ chats, to }: { chats: GroupedChat[]; to: number | null }) =>
      changeEach(
        chats.filter((chat) => chat.projectId !== to),
        'move',
        ({ id }) => updateConversation(id, { projectId: to })
      ),
    onSuccess: async ({ changed, failed }, { to }) => {
      if (changed.length > 0) {
        movedToast(queryClient, to, () => moveBack.mutate(changed));
      }

      await refreshChats();
      onDone(failed);
    },
  });

  const remove = useMutation({
    mutationFn: (chats: GroupedChat[]) =>
      changeEach(chats, 'delete', ({ id }) =>
        moveToTrash({ id, kind: 'conversation' })
      ),
    onSuccess: async ({ changed, failed }) => {
      const path = currentPath();
      const inside = changed.some(({ id }) => path === `/c/${id}`);

      if (changed.length > 0) {
        trashed(
          `${plural(changed.length, 'chat')} moved to Trash.`,
          changed.map(({ id }) => ({ id, kind: 'conversation' })),
          inside ? path : undefined
        );
      }

      if (inside) {
        await navigate({ to: '/' });
      }

      await invalidateAll(queryClient, trashedQueryKeys);
      onDone(failed);
    },
  });

  return {
    move: move.mutate,
    pending: pin.isPending || move.isPending || remove.isPending,
    pin: pin.mutate,
    remove: remove.mutate,
  };
}
