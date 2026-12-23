import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useIsFocused } from 'expo-router';
import type { InferRequestType, InferResponseType } from 'hono/client';

import { call, client } from './client';

type ChatPage = InferResponseType<typeof client.conversations.$get, 200>;

type ChatQuery = InferRequestType<typeof client.conversations.$get>['query'];

type Preferences = InferResponseType<
  typeof client.preferences.$get,
  200
>['preferences'];

export type Chat = Omit<
  ChatPage['conversations'][number],
  'pinned' | 'projectId'
>;

const RUNNING_INTERVAL = 2_000;

export const chatsKey = ['conversations'];

const preferencesKey = ['preferences'];

const projectsKey = ['projects'];

function pollWhileRunning(chats: Chat[] | undefined) {
  return chats?.some(({ running }) => running) ? RUNNING_INTERVAL : false;
}

export function useChatSort() {
  const queryClient = useQueryClient();

  const subscribed = useIsFocused();

  const { data } = useQuery({
    queryKey: preferencesKey,
    queryFn: async ({ signal }) =>
      (await call(client.preferences.$get(undefined, { init: { signal } })))
        .preferences,
    subscribed,
  });

  const save = useMutation({
    mutationFn: (chatSort: Preferences['chatSort']) =>
      call(client.preferences.$patch({ json: { chatSort } })),
    onMutate: (chatSort) =>
      queryClient.setQueryData<Preferences>(
        preferencesKey,
        (previous) => previous && { ...previous, chatSort }
      ),
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: preferencesKey }),
  });

  return [data?.chatSort ?? 'activity', save.mutate] as const;
}

export function useChats(
  filter: NonNullable<ChatQuery['filter']>,
  sort: Preferences['chatSort']
) {
  const subscribed = useIsFocused();

  return useInfiniteQuery({
    queryKey: [...chatsKey, filter, sort],
    queryFn: ({ pageParam, signal }) =>
      call(
        client.conversations.$get(
          { query: { cursor: pageParam, filter, sort } },
          { init: { signal } }
        )
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: ({ next }) => next ?? undefined,
    refetchInterval: ({ state }) =>
      pollWhileRunning(
        state.data?.pages.flatMap(({ conversations }) => conversations)
      ),
    select: ({ pages }) => pages.flatMap(({ conversations }) => conversations),
    subscribed,
  });
}

export function useSharedChats() {
  const subscribed = useIsFocused();

  return useQuery({
    queryKey: [...chatsKey, 'shared'],
    queryFn: async ({ signal }) =>
      (
        await call(
          client.conversations.shared.$get(undefined, { init: { signal } })
        )
      ).chats,
    refetchInterval: ({ state }) => pollWhileRunning(state.data) || 30_000,
    subscribed,
  });
}

export function useProjects() {
  const subscribed = useIsFocused();

  return useQuery({
    queryKey: projectsKey,
    queryFn: async ({ signal }) =>
      (await call(client.projects.$get(undefined, { init: { signal } })))
        .projects,
    subscribed,
  });
}
