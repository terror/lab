import { useCurrentPath } from '@/lib/location';
import {
  readStored,
  removeStored,
  settleUnsent,
  usePersistentState,
  useUnsent,
  writeStored,
} from '@/lib/storage';
import type { PlanStep, sortSchema } from '@lab/server/schemas';
import {
  hashKey,
  type InfiniteData,
  infiniteQueryOptions,
  type QueryClient,
  queryOptions,
  skipToken,
  useInfiniteQuery,
  useMutation,
  useMutationState,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import type { InferRequestType, InferResponseType } from 'hono/client';
import { type SetStateAction, useCallback } from 'react';
import { z } from 'zod';

import type { Attachment } from './attachments';
import { call, callIfFound, client } from './client';
import type { ModelChoice } from './models';
import { useLateError, useRefreshMutation } from './mutations';
import { pagedList } from './paged-list';
import { usePreference } from './preferences';

type ConversationSort = z.infer<typeof sortSchema>;

export const conversationsQueryKey = ['conversations'];

const summaryKey = 'summary';

export function refreshChatLists(queryClient: QueryClient) {
  return queryClient.invalidateQueries({
    predicate: ({ queryKey }) => queryKey[1] !== summaryKey,
    queryKey: conversationsQueryKey,
  });
}

export type ChatScope =
  | { filter: 'all' }
  | { filter: 'pinned' }
  | { filter: 'recent' }
  | { project: number };

const pinned: ChatScope = { filter: 'pinned' };

const recent: ChatScope = { filter: 'recent' };

const everything: ChatScope = { filter: 'all' };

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
    queryKey: [...conversationsQueryKey, scope, sort],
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
      query && hashKey([query.queryKey[1]]) === hashKey([scope])
        ? previous
        : undefined,
    refetchInterval: ({ state }) => {
      const running = state.data?.pages.some(({ conversations }) =>
        conversations.some((conversation) => conversation.running)
      );

      return running ? 2_000 : false;
    },
    select: ({ pages }) => pages.flatMap(({ conversations }) => conversations),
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

export const OPENING_FRESH_MS = 5_000;

export function conversationSummaryQueryOptions(id: number | undefined) {
  return queryOptions({
    queryKey: [...conversationsQueryKey, summaryKey, id],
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
  queryKey: [...conversationsQueryKey, 'unread'],
  queryFn: ({ signal }) =>
    call(client.conversations.unread.$get(undefined, { init: { signal } })),
  refetchInterval: ({ state }) =>
    (state.data?.runs?.length ?? 0) + (state.data?.waiting?.length ?? 0) > 0
      ? 2_000
      : 30_000,
});

export type UnreadChats = InferResponseType<
  typeof client.conversations.unread.$get,
  200
>;

export function useUnreadChats() {
  return useQuery(unreadChatsQueryOptions);
}

export function useConversations(scope = recent) {
  const [sort] = usePreference('chatSort');

  return pagedList(useInfiniteQuery(conversationsQueryOptions(scope, sort)));
}

export type ListedChat = InferResponseType<
  typeof client.conversations.$get,
  200
>['conversations'][number];

export function useLatestChats() {
  return pagedList(
    useInfiniteQuery({
      ...conversationsQueryOptions(everything, 'activity'),
      refetchInterval: false,
    })
  );
}

async function createConversation(
  content: string,
  attachments: Attachment[],
  model: ModelChoice | undefined,
  { people, projectId }: { people?: string[]; projectId?: number }
) {
  const { id } = await call(
    client.conversations.$post({
      json: {
        attachments,
        content,
        model: model && { id: model.id, provider: model.provider },
        people,
        projectId,
        thinkingLevel: model?.thinkingLevel,
      },
    })
  );

  return id;
}

export const startChatKey = [...conversationsQueryKey, 'start'];

const backgroundChatKey = [...conversationsQueryKey, 'background'];

export function useStartChat({
  background = false,
  inlineError = true,
  people,
  projectId,
}: {
  background?: boolean;
  inlineError?: boolean;
  people?: string[];
  projectId?: number;
} = {}) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const currentPath = useCurrentPath();
  const lateError = useLateError();

  return useMutation({
    meta: { inlineError },
    mutationKey: background ? backgroundChatKey : startChatKey,
    mutationFn: ({
      attachments,
      content,
      model,
    }: {
      attachments: Attachment[];
      content: string;
      model: ModelChoice | undefined;
    }) =>
      createConversation(content, attachments, model, { people, projectId }),
    onError: inlineError ? lateError : undefined,
    onMutate: currentPath,
    onSuccess: async (id, _variables, from) => {
      if (!background && currentPath() === from) {
        await navigate({ params: { id }, to: '/c/$id' });
      }

      void refreshChatLists(queryClient);
    },
  });
}

export type Fork = InferResponseType<
  (typeof client.conversations)[':id']['$get'],
  200
>['forks'][number];

export type BranchRequest = InferRequestType<
  (typeof client.conversations)[':id']['branches']['$post']
>['json'];

function editKey(id: number | undefined, entryId: number | undefined) {
  return `edit:${id}:${entryId}`;
}

export function useUnsentEdit(id?: number, entryId?: number) {
  return useUnsent<string | undefined>(editKey(id, entryId), undefined);
}

export function useBranch(id: number) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const currentPath = useCurrentPath();

  return useMutation({
    mutationFn: async (json: BranchRequest) => {
      const branch = await call(
        client.conversations[':id'].branches.$post({
          json,
          param: { id: String(id) },
        })
      );

      return branch.id;
    },
    onMutate: currentPath,
    onSuccess: async (branch, json, from) => {
      if (currentPath() === from) {
        await navigate({ params: { id: branch }, to: '/c/$id' });
      }

      if (json.kind === 'edit') {
        settleUnsent(editKey(id, json.entryId), json.content);
      }

      await queryClient.invalidateQueries({ queryKey: conversationsQueryKey });
    },
  });
}

export async function updateConversation(
  id: number,
  json: { pinned?: boolean; projectId?: number | null; title?: string }
) {
  await call(
    client.conversations[':id'].$patch({ param: { id: String(id) }, json })
  );
}

export function usePinnedConversations() {
  return useConversations(pinned);
}

export function useAnswer<T extends string>(
  id: number | undefined,
  callId: string
) {
  return useRefreshMutation(
    async (answer: T) => {
      await call(
        client.conversations[':id'].answers.$post({
          json: { answer, callId },
          param: { id: String(id ?? 0) },
        })
      );
    },
    { inlineError: true, invalidate: [conversationsQueryKey] }
  );
}

export async function editPlan(id: number, steps: PlanStep[]) {
  await call(
    client.conversations[':id'].plan.$put({
      json: { steps },
      param: { id: String(id) },
    })
  );
}

export async function deleteConversation(id: number) {
  await call(
    client.conversations[':id'].$delete({ param: { id: String(id) } })
  );
}

const draftSchema = z.string();

type DraftId = number | 'new' | 'scheduled' | 'shared' | `project:${number}`;

function draftKey(id: DraftId) {
  return `draft:${id}`;
}

export function clearDraft(id: DraftId) {
  removeStored(draftKey(id));
}

export function settleDraft(id: DraftId, sent: string) {
  if (readStored(draftKey(id), draftSchema, '').trim() === sent) {
    clearDraft(id);
  }
}

export function writeDraft(id: DraftId, text: string) {
  writeStored(draftKey(id), text);
}

export function useDraft(id: DraftId) {
  const [draft, storeDraft] = usePersistentState(draftKey(id), draftSchema, '');

  const setDraft = useCallback(
    (next: SetStateAction<string>) =>
      storeDraft(
        typeof next === 'function'
          ? next(readStored(draftKey(id), draftSchema, ''))
          : next
      ),
    [id, storeDraft]
  );

  return [draft, setDraft] as const;
}

export function appendDraft(id: DraftId, message: string) {
  writeDraft(
    id,
    addToDraft(readStored(draftKey(id), draftSchema, ''), message)
  );
}

export function addToDraft(draft: string, message: string) {
  return draft.trim() ? `${draft.trimEnd()}\n\n${message}` : message;
}

export async function sendMessage(
  id: number,
  content: string,
  attachments: Attachment[],
  steer: boolean
) {
  await call(
    client.conversations[':id'].messages.$post({
      param: { id: String(id) },
      json: { attachments, content, steer },
    })
  );
}

export async function compactConversation(id: number) {
  await call(
    client.conversations[':id'].compact.$post({ param: { id: String(id) } })
  );
}

export async function readConversation(id: number) {
  await call(
    client.conversations[':id'].read.$post({ param: { id: String(id) } })
  );
}

export async function abortConversation(id: number) {
  const { withdrawn } = await call(
    client.conversations[':id'].abort.$post({ param: { id: String(id) } })
  );

  return withdrawn;
}

export async function retryChat(id: number, model?: ModelChoice) {
  await call(
    client.conversations[':id'].retry.$post({
      json: { model },
      param: { id: String(id) },
    })
  );
}

export async function cancelSubmission(id: number, submission: number) {
  await call(
    client.conversations[':id'].submissions[':submissionId'].$delete({
      param: { id: String(id), submissionId: String(submission) },
    })
  );
}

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

  if (summary.data) {
    return summary.data.title;
  }

  return [recent, pinned]
    .flatMap((scope) =>
      queryClient.getQueriesData<InfiniteData<{ conversations: ListedChat[] }>>(
        { queryKey: [...conversationsQueryKey, scope] }
      )
    )
    .flatMap(([, data]) => data?.pages ?? [])
    .flatMap(({ conversations }) => conversations)
    .find((chat) => chat.id === id)?.title;
}

export async function prefetchSidebar(
  queryClient: QueryClient,
  sort: ConversationSort
) {
  await Promise.allSettled([
    queryClient.infiniteQuery(conversationsQueryOptions(recent, sort)),
    queryClient.infiniteQuery(conversationsQueryOptions(pinned, sort)),
  ]);
}
