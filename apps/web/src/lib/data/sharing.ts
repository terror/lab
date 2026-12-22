import { queryOptions, useQuery } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';

import { call, client } from './client';
import { conversationsQueryKey } from './conversations';
import { useRefreshMutation } from './mutations';

export type ChatPerson = InferResponseType<
  typeof client.conversations.people.$get,
  200
>['people'][number];

const chatPeopleQueryOptions = queryOptions({
  queryKey: ['chat-people'],
  queryFn: ({ signal }) =>
    call(client.conversations.people.$get(undefined, { init: { signal } })),
  staleTime: 60_000,
});

export function useWorkspacePeople() {
  return useQuery(chatPeopleQueryOptions);
}

const sharedChatsQueryOptions = queryOptions({
  queryKey: [...conversationsQueryKey, 'shared'],
  queryFn: ({ signal }) =>
    call(client.conversations.shared.$get(undefined, { init: { signal } })),
  refetchInterval: ({ state }) =>
    state.data?.chats?.some(({ running }) => running) ? 2_000 : 30_000,
});

export function useSharedChats() {
  return useQuery(sharedChatsQueryOptions);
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
    { inlineError: true, invalidate: [conversationsQueryKey] }
  );
}

export function leaveChat(id: number) {
  return call(
    client.conversations[':id'].leave.$post({ param: { id: String(id) } })
  );
}
