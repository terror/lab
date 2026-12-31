import type { sortSchema } from '@lab/protocol/schemas';
import {
  hashKey,
  infiniteQueryOptions,
  type QueryClient,
  queryOptions,
  skipToken,
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';
import { useEffect, useEffectEvent, useRef } from 'react';
import type { z } from 'zod';

import {
  ACTIVE_CHATS_MS,
  IDLE_CHATS_MS,
  activeKey,
  hasStaleRun,
  markActive,
} from './chats';
import { call, callIfFound, client } from './client';
import { pagedList } from './paged-list';
import { usePreference } from './preferences';

export type ConversationSort = z.infer<typeof sortSchema>;

const chats = ['conversations'];

export const chatKeys = {
  all: chats,
  artifacts: [...chats, 'artifacts'],
  documents: [...chats, 'documents'],
  lists: [...chats, 'lists'],
  summary: (id: number | undefined) => [...chats, 'summary', id],
};

export const OPENING_FRESH_MS = 5_000;

export function refreshChatLists(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ queryKey: chatKeys.lists });
}

export function refreshSummary(queryClient: QueryClient, id: number) {
  return queryClient.invalidateQueries({ queryKey: chatKeys.summary(id) });
}

export type ChatScope =
  | { filter: 'all' }
  | { filter: 'pinned' }
  | { filter: 'recent' }
  | { project: number };

export const pinned: ChatScope = { filter: 'pinned' };

export const recent: ChatScope = { filter: 'recent' };

export const everything: ChatScope = { filter: 'all' };

function scopeQuery(scope: ChatScope) {
  return 'project' in scope
    ? { filter: 'all' as const, project: String(scope.project) }
    : { filter: scope.filter };
}

export function conversationsQueryOptions(
  scope: ChatScope,
  sort: ConversationSort
) {
  return infiniteQueryOptions({
    queryKey: [...chatKeys.lists, scope, sort],
    queryFn: ({ pageParam, signal }) =>
      call(
        client.conversations.$get(
          { query: { cursor: pageParam, ...scopeQuery(scope), sort } },
          { init: { signal } }
        )
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: ({ next }) => next ?? undefined,
    placeholderData: (previous, query) =>
      query && hashKey([query.queryKey[2]]) === hashKey([scope])
        ? previous
        : undefined,
    select: ({ pages }) => pages.flatMap(({ conversations }) => conversations),
    staleTime: OPENING_FRESH_MS,
  });
}

function loadSummary(id: number, signal: AbortSignal) {
  return callIfFound(
    client.conversations[':id'].$get(
      { param: { id: String(id) } },
      { init: { signal } }
    )
  );
}

export function conversationSummaryQueryOptions(id: number | undefined) {
  return queryOptions({
    queryKey: chatKeys.summary(id),
    queryFn:
      id === undefined ? skipToken : ({ signal }) => loadSummary(id, signal),
    refetchInterval: ({ state }) => (state.data?.running ? 2_000 : false),
    retry: false,
    staleTime: OPENING_FRESH_MS,
  });
}

export function useConversationSummary(id: number | undefined) {
  return useQuery(conversationSummaryQueryOptions(id));
}

export const unreadChatsQueryOptions = queryOptions({
  queryKey: [...chatKeys.lists, 'unread'],
  queryFn: ({ signal }) =>
    call(client.conversations.unread.$get(undefined, { init: { signal } })),
  refetchInterval: ({ state }) =>
    (state.data?.runs?.length ?? 0) + (state.data?.waiting?.length ?? 0) > 0
      ? 2_000
      : 30_000,
});

export const backgroundChatsQueryOptions = queryOptions({
  ...unreadChatsQueryOptions,
  refetchInterval: ({ state }) => (state.data?.runs?.length ? 2_000 : 60_000),
  refetchIntervalInBackground: true,
});

export type UnreadChats = InferResponseType<
  typeof client.conversations.unread.$get,
  200
>;

export function useUnreadChats() {
  return useQuery(unreadChatsQueryOptions);
}

const activeChatsQueryOptions = queryOptions({
  queryKey: [...chatKeys.lists, 'active'],
  queryFn: ({ signal }) =>
    call(client.conversations.active.$get(undefined, { init: { signal } })),
  refetchInterval: ({ state }) =>
    state.data?.chats?.length ? ACTIVE_CHATS_MS : IDLE_CHATS_MS,
});

export function useActiveChats(refresh: () => unknown) {
  const { data } = useQuery(activeChatsQueryOptions);

  const key = activeKey(data?.chats);
  const seen = useRef(key);
  const onChange = useEffectEvent(refresh);

  useEffect(() => {
    if (seen.current !== undefined && seen.current !== key) {
      onChange();
    }

    seen.current = key;
  }, [key]);

  return data?.chats;
}

export function useConversations(scope = recent) {
  const [sort] = usePreference('chatSort');
  const queryClient = useQueryClient();

  const options = conversationsQueryOptions(scope, sort);

  const active = useActiveChats(() =>
    queryClient.invalidateQueries({ exact: true, queryKey: options.queryKey })
  );

  const list = pagedList(
    useInfiniteQuery({
      ...options,
      refetchInterval: ({ state }) =>
        hasStaleRun(
          state.data?.pages.flatMap(({ conversations }) => conversations) ?? [],
          active
        ) && ACTIVE_CHATS_MS,
    })
  );

  return list.status === 'ready'
    ? { ...list, items: markActive(list.items, active) }
    : list;
}

export type ListedChat = InferResponseType<
  typeof client.conversations.$get,
  200
>['conversations'][number];

export function useLatestChats() {
  return pagedList(
    useInfiniteQuery(conversationsQueryOptions(everything, 'activity'))
  );
}

export function usePinnedConversations() {
  return useConversations(pinned);
}
