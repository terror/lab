import type { PlanStep } from '@lab/protocol/plan';
import type { InfiniteData, QueryClient } from '@tanstack/react-query';

import type { Attachment } from './attachments';
import { call, client } from './client';
import {
  type ListedChat,
  conversationsQueryKey,
  unreadChatsQueryOptions,
} from './conversations';
import type { ModelChoice } from './models';
import { useRefreshMutation } from './mutations';
import { sharedChatsQueryOptions } from './sharing';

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
    { invalidate: [conversationsQueryKey] }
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

export function readConversation(id: number) {
  return call(
    client.conversations[':id'].read.$post({ param: { id: String(id) } })
  );
}

export function showsUnread(queryClient: QueryClient, id: number) {
  const unread = queryClient.getQueryData(unreadChatsQueryOptions.queryKey);

  const shared = queryClient.getQueryData(sharedChatsQueryOptions.queryKey);

  const listed = queryClient
    .getQueriesData<InfiniteData<{ conversations: ListedChat[] }>>({
      predicate: ({ queryKey }) => typeof queryKey[1] === 'object',
      queryKey: conversationsQueryKey,
      type: 'active',
    })
    .flatMap(([, data]) => data?.pages ?? [])
    .flatMap(({ conversations }) => conversations);

  return [
    ...(unread?.chats ?? []),
    ...(unread?.messages ?? []),
    ...[...(shared?.chats ?? []), ...listed].filter((chat) => chat.unread),
  ].some((chat) => chat.id === id);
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
