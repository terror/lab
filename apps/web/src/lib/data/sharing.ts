import { queryOptions, useQuery, useQueryClient } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';

import {
  ACTIVE_CHATS_MS,
  IDLE_CHATS_MS,
  hasStaleRun,
  markActive,
} from './chats';
import { call, client } from './client';
import { conversationsQueryKey, useActiveChats } from './conversations';
import { useRefreshMutation } from './mutations';

export type ChatPerson = InferResponseType<
  typeof client.conversations.people.$get,
  200
>['people'][number];

export const chatPeopleQueryOptions = queryOptions({
  queryKey: ['chat-people'],
  queryFn: ({ signal }) =>
    call(client.conversations.people.$get(undefined, { init: { signal } })),
  staleTime: 60_000,
});

export function useWorkspacePeople() {
  return useQuery(chatPeopleQueryOptions);
}

export const sharedChatsQueryOptions = queryOptions({
  queryKey: [...conversationsQueryKey, 'shared'],
  queryFn: ({ signal }) =>
    call(client.conversations.shared.$get(undefined, { init: { signal } })),
});

export function useSharedChats() {
  const queryClient = useQueryClient();

  const active = useActiveChats(() =>
    queryClient.invalidateQueries(sharedChatsQueryOptions)
  );

  return useQuery({
    ...sharedChatsQueryOptions,
    refetchInterval: ({ state }) =>
      hasStaleRun(state.data?.chats ?? [], active)
        ? ACTIVE_CHATS_MS
        : IDLE_CHATS_MS,
    select: ({ chats }) => ({
      chats: markActive(chats ?? [], active).map((chat) => ({
        ...chat,
        pinned: false,
        projectId: null,
      })),
    }),
  });
}

export function useChatPeopleUpdate(id: number) {
  return useRefreshMutation(
    (people: string[]) =>
      call(
        client.conversations[':id'].people.$put({
          json: { people },
          param: { id: String(id) },
        })
      ),
    { invalidate: [conversationsQueryKey] }
  );
}

export function leaveChat(id: number) {
  return call(
    client.conversations[':id'].leave.$post({ param: { id: String(id) } })
  );
}
