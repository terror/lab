import {
  ACTIVE_CHATS_MS,
  IDLE_CHATS_MS,
  activeKey,
  hasStaleRun,
  markActive,
} from '@lab/client/chats';
import { PROJECT_NAME_LENGTH } from '@lab/protocol/lengths';
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useIsFocused, useRouter } from 'expo-router';
import type { InferRequestType, InferResponseType } from 'hono/client';
import { useEffect, useEffectEvent, useRef } from 'react';
import { Alert } from 'react-native';

import { call, client } from './client';
import { typedName } from './names';

type ChatPage = InferResponseType<typeof client.conversations.$get, 200>;

type ChatQuery = InferRequestType<typeof client.conversations.$get>['query'];

type Preferences = InferResponseType<
  typeof client.preferences.$get,
  200
>['preferences'];

export type Chat = ChatPage['conversations'][number];

const chatsKey = ['conversations'];

const preferencesKey = ['preferences'];

const projectsKey = ['projects'];

function useActiveChats(queryKey: readonly string[]) {
  const queryClient = useQueryClient();

  const { data } = useQuery({
    queryKey: [...chatsKey, 'active'],
    queryFn: async ({ signal }) =>
      (
        await call(
          client.conversations.active.$get(undefined, { init: { signal } })
        )
      ).chats,
    refetchInterval: ({ state }) =>
      state.data?.length ? ACTIVE_CHATS_MS : IDLE_CHATS_MS,
    subscribed: useIsFocused(),
  });

  const key = activeKey(data);

  const seen = useRef(key);

  const refresh = useEffectEvent(() =>
    queryClient.invalidateQueries({ exact: true, queryKey })
  );

  useEffect(() => {
    if (seen.current !== undefined && seen.current !== key) {
      void refresh();
    }

    seen.current = key;
  }, [key]);

  return data;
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
    onError: ({ message }) => Alert.alert(message),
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

  const queryKey = [...chatsKey, filter, sort];

  const active = useActiveChats(queryKey);

  return useInfiniteQuery({
    queryKey,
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
      hasStaleRun(
        state.data?.pages.flatMap(({ conversations }) => conversations) ?? [],
        active
      ) && ACTIVE_CHATS_MS,
    select: ({ pages }) =>
      markActive(
        pages.flatMap(({ conversations }) => conversations),
        active
      ),
    subscribed,
  });
}

export function useSharedChats() {
  const subscribed = useIsFocused();

  const queryKey = [...chatsKey, 'shared'];

  const active = useActiveChats(queryKey);

  return useQuery({
    queryKey,
    queryFn: async ({ signal }) =>
      (
        await call(
          client.conversations.shared.$get(undefined, { init: { signal } })
        )
      ).chats.map((chat) => ({ ...chat, pinned: false, projectId: null })),
    refetchInterval: ({ state }) =>
      hasStaleRun(state.data ?? [], active) ? ACTIVE_CHATS_MS : IDLE_CHATS_MS,
    select: (chats) => markActive(chats, active),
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

export function useWorkspacePeople() {
  return useQuery({
    queryKey: ['chat-people'],
    queryFn: async ({ signal }) =>
      (
        await call(
          client.conversations.people.$get(undefined, { init: { signal } })
        )
      ).people,
    staleTime: 60_000,
  });
}

export function useNewProject() {
  const queryClient = useQueryClient();

  const router = useRouter();

  const { mutate } = useMutation({
    mutationFn: (name: string) =>
      call(client.projects.$post({ json: { name } })),
    onError: ({ message }) => Alert.alert(message),
    onSuccess: async ({ project }) => {
      router.push(`/projects/${project.id}`);

      await queryClient.invalidateQueries({ queryKey: projectsKey });
    },
  });

  const submit = (name: string | undefined) => {
    const typed = typedName(name, PROJECT_NAME_LENGTH);

    if (typed) {
      mutate(typed);
    }
  };

  return () =>
    Alert.prompt('New project', 'Projects keep related chats together.', [
      { style: 'cancel', text: 'Cancel' },
      { onPress: submit, text: 'Create' },
    ]);
}
