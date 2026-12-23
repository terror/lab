import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useIsFocused } from 'expo-router';
import type { InferRequestType, InferResponseType } from 'hono/client';
import { Alert } from 'react-native';

import { call, client } from './client';

type ChatPage = InferResponseType<typeof client.conversations.$get, 200>;

type ChatQuery = InferRequestType<typeof client.conversations.$get>['query'];

type Preferences = InferResponseType<
  typeof client.preferences.$get,
  200
>['preferences'];

export type Chat = ChatPage['conversations'][number];

const RUNNING_INTERVAL = 2_000;

const chatsKey = ['conversations'];

const preferencesKey = ['preferences'];

const projectsKey = ['projects'];

function pollWhileRunning(chats: Chat[] | undefined) {
  return chats?.some(({ running }) => running) ? RUNNING_INTERVAL : false;
}

export function usePreferences() {
  const subscribed = useIsFocused();

  return useQuery({
    queryKey: preferencesKey,
    queryFn: async ({ signal }) =>
      (await call(client.preferences.$get(undefined, { init: { signal } })))
        .preferences,
    subscribed,
  });
}

export function useChatSort() {
  const queryClient = useQueryClient();

  const { data } = usePreferences();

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
      ).chats.map((chat) => ({ ...chat, pinned: false, projectId: null })),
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

export function useChatActions({ id, pinned }: Chat) {
  const queryClient = useQueryClient();

  const param = { id: String(id) };

  const chat = client.conversations[':id'];

  const { mutate } = useMutation({
    mutationFn: (action: () => Promise<unknown>) => action(),
    onError: ({ message }) => Alert.alert(message),
    onSettled: () =>
      Promise.all(
        [chatsKey, projectsKey].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey })
        )
      ),
  });

  const update = (json: InferRequestType<typeof chat.$patch>['json']) =>
    mutate(() => call(chat.$patch({ json, param })));

  const restore = () =>
    mutate(() =>
      call(
        client.trash[':kind'][':id'].restore.$post({
          param: { ...param, kind: 'conversation' },
        })
      )
    );

  return {
    leave: () => mutate(() => call(chat.leave.$post({ param }))),
    move: (projectId: number | null) => update({ projectId }),
    pin: () => update({ pinned: !pinned }),
    remove: () =>
      mutate(async () => {
        await call(chat.$delete({ param }));

        Alert.alert('Chat moved to Trash.', undefined, [
          { onPress: restore, text: 'Undo' },
          { isPreferred: true, text: 'OK' },
        ]);
      }),
    rename: (title: string) => update({ title }),
  };
}
