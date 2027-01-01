import {
  type InfiniteData,
  useMutationState,
  useQueryClient,
} from '@tanstack/react-query';

import {
  type ListedChat,
  chatKeys,
  pinned,
  recent,
  useConversationSummary,
} from './conversations';

export function renameKey(id: number | undefined) {
  return ['rename-chat', id];
}

export function useNewTitle(id: number | undefined) {
  return useMutationState({
    filters: { mutationKey: renameKey(id), status: 'pending' },
    select: ({ state }) => state.variables as string,
  }).at(-1);
}

export function useChatTitle(id: number | undefined) {
  const queryClient = useQueryClient();
  const summary = useConversationSummary(id);
  const renamed = useNewTitle(id);

  if (renamed !== undefined) {
    return renamed;
  }

  if (summary.data?.temporary) {
    return 'Temporary chat';
  }

  if (summary.data) {
    return summary.data.title;
  }

  return [recent, pinned]
    .flatMap((scope) =>
      queryClient.getQueriesData<InfiniteData<{ conversations: ListedChat[] }>>(
        { queryKey: [...chatKeys.lists, scope] }
      )
    )
    .flatMap(([, data]) => data?.pages ?? [])
    .flatMap(({ conversations }) => conversations)
    .find((chat) => chat.id === id)?.title;
}
