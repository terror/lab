import {
  infiniteQueryOptions,
  keepPreviousData,
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';
import { Alert } from 'react-native';
import { z } from 'zod';

import { call, client } from './client';
import { type Draft, type DraftKey, returnToDraft } from './drafts';
import { currentServer, onServerChange } from './server';

export const chatKeys = { list: ['chats'], search: ['search'] };

export const chatsQueryOptions = infiniteQueryOptions({
  queryFn: ({ pageParam, signal }) =>
    call(
      client().conversations.$get(
        { query: { cursor: pageParam, filter: 'all', sort: 'activity' } },
        { init: { signal } }
      )
    ),
  initialPageParam: undefined as string | undefined,
  getNextPageParam: ({ next }) => next ?? undefined,
  queryKey: chatKeys.list,
});

export const pinnedQueryOptions = queryOptions({
  queryFn: ({ signal }) =>
    call(
      client().conversations.$get(
        { query: { filter: 'pinned', limit: '100', sort: 'activity' } },
        { init: { signal } }
      )
    ),
  queryKey: [...chatKeys.list, 'pinned'],
  select: ({ conversations }) => conversations,
});

export const sharedQueryOptions = queryOptions({
  queryFn: ({ signal }) =>
    call(
      client().conversations.shared.$get(
        { query: { limit: '100' } },
        { init: { signal } }
      )
    ),
  queryKey: [...chatKeys.list, 'shared'],
  select: ({ chats }) => chats,
});

export function chatQueryOptions(id: number) {
  return queryOptions({
    queryFn: ({ signal }) =>
      call(
        client().conversations[':id'].$get(
          { param: { id: String(id) } },
          { init: { signal } }
        )
      ),
    queryKey: [...chatKeys.list, id],
    refetchInterval: ({ state }) => (state.data?.running ? 2000 : false),
  });
}

const preferencesQueryOptions = queryOptions({
  queryFn: ({ signal }) =>
    call(client().preferences.$get(undefined, { init: { signal } })),
  queryKey: ['preferences'],
});

const sessionSchema = z.object({ user: z.object({ id: z.string() }) });

export const meQueryOptions = queryOptions({
  queryFn: async ({ signal }) => {
    const response = await fetch(`${currentServer()}/api/auth/get-session`, {
      signal,
    });

    return sessionSchema.parse(await response.json()).user.id;
  },
  queryKey: ['me'],
  staleTime: 'static',
});

type Unsent = { draft: Draft; requestId: string };

const unsent = new Map<DraftKey, Unsent>();

onServerChange(() => unsent.clear());

function sameDraft(a: Draft, b: Draft) {
  return (
    a.content === b.content &&
    a.attachments.length === b.attachments.length &&
    a.attachments.every(
      (attachment, index) => attachment === b.attachments[index]
    )
  );
}

function unsentRequest(key: DraftKey, draft: Draft) {
  const last = unsent.get(key);

  if (last && sameDraft(last.draft, draft)) {
    return last.requestId;
  }

  const requestId = randomUUID();

  unsent.set(key, { draft, requestId });

  return requestId;
}

async function send(key: DraftKey, draft: Draft, steer: boolean) {
  const json = {
    attachments: [...draft.attachments],
    content: draft.content,
    requestId: unsentRequest(key, draft),
  };

  if (key === 'new') {
    const { id } = await call(client().conversations.$post({ json }));

    return id;
  }

  await call(
    client().conversations[':id'].messages.$post({
      json: { ...json, steer },
      param: { id: String(key) },
    })
  );

  return key;
}

export function useSend(key: DraftKey) {
  const queryClient = useQueryClient();

  const { data } = useQuery(preferencesQueryOptions);

  const steer = data?.preferences.followUp !== 'queue';

  return useMutation({
    mutationFn: (draft: Draft) => send(key, draft, steer),
    onError: (_error, draft) => returnToDraft(key, [draft]),
    onSuccess: () => {
      unsent.delete(key);

      void queryClient.invalidateQueries({ queryKey: chatKeys.list });
    },
  });
}

type Answer = { answer: string; callId: string };

export function useAnswers(id: number) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (answers: Answer[]) => {
      await call(
        client().conversations[':id'].answers.$post({
          json: { answers },
          param: { id: String(id) },
        })
      );
    },
    onError: ({ message }) => Alert.alert(message),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: chatKeys.list }),
  });
}

export function useAlwaysApprove() {
  return useMutation({
    mutationFn: async ({
      connector,
      name,
    }: {
      connector: number;
      name: string;
    }) => {
      await call(
        client().connectors[':id'].tools.$put({
          json: { choices: { [name]: 'allow' } },
          param: { id: String(connector) },
        })
      );
    },
    onError: ({ message }) => Alert.alert(message),
  });
}

export function useRetry(id: number) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () => {
      await call(
        client().conversations[':id'].retry.$post({
          json: {},
          param: { id: String(id) },
        })
      );
    },
    onError: ({ message }) => Alert.alert(message),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: chatKeys.list }),
  });
}

export function useStop(id: number) {
  return useMutation({
    mutationFn: async () => {
      const { withdrawn } = await call(
        client().conversations[':id'].abort.$post({
          param: { id: String(id) },
        })
      );

      return withdrawn;
    },
    onSuccess: (withdrawn) => {
      unsent.delete(id);

      returnToDraft(id, withdrawn);
    },
  });
}

export function useChatSearch(query: string) {
  return useQuery({
    enabled: query !== '',
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      call(client().search.$get({ query: { q: query } }, { init: { signal } })),
    queryKey: [...chatKeys.search, query],
    select: ({ chats }) => chats,
  });
}

type ChatChange = { pinned: boolean } | { title: string };

export function useChangeChat(id: number) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (change: ChatChange | 'delete') => {
      const param = { id: String(id) };

      const chat = client().conversations[':id'];

      await call(
        change === 'delete'
          ? chat.$delete({ param })
          : chat.$patch({ json: change, param })
      );
    },
    onError: ({ message }) => Alert.alert(message),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: chatKeys.list }),
        queryClient.invalidateQueries({ queryKey: chatKeys.search }),
      ]),
  });
}

export async function markRead(id: number) {
  await call(
    client().conversations[':id'].read.$post({ param: { id: String(id) } })
  );
}
