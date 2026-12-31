import {
  infiniteQueryOptions,
  queryOptions,
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';

import {
  ACTIVE_CHATS_MS,
  IDLE_CHATS_MS,
  hasStaleRun,
  markActive,
} from './chats';
import { call, client } from './client';
import { chatKeys, useActiveChats } from './conversations';
import { useRefreshMutation } from './mutations';
import { pagedList } from './paged-list';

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

export const sharedChatsQueryOptions = infiniteQueryOptions({
  queryKey: [...chatKeys.lists, 'shared'],
  queryFn: ({ pageParam, signal }) =>
    call(
      client.conversations.shared.$get(
        { query: { cursor: pageParam } },
        { init: { signal } }
      )
    ),
  initialPageParam: undefined as string | undefined,
  getNextPageParam: ({ next }) => next ?? undefined,
  select: ({ pages }) =>
    pages.flatMap(({ chats }) =>
      (chats ?? []).map((chat) => ({ ...chat, pinned: false, projectId: null }))
    ),
});

export function useSharedChats() {
  const queryClient = useQueryClient();

  const active = useActiveChats(() =>
    queryClient.invalidateQueries(sharedChatsQueryOptions)
  );

  const list = pagedList(
    useInfiniteQuery({
      ...sharedChatsQueryOptions,
      refetchInterval: ({ state }) =>
        hasStaleRun(
          state.data?.pages.flatMap(({ chats }) => chats ?? []) ?? [],
          active
        )
          ? ACTIVE_CHATS_MS
          : IDLE_CHATS_MS,
    })
  );

  return list.status === 'ready'
    ? { ...list, items: markActive(list.items, active) }
    : list;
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
    { invalidate: [chatKeys.all] }
  );
}

export function leaveChat(id: number) {
  return call(
    client.conversations[':id'].leave.$post({ param: { id: String(id) } })
  );
}
