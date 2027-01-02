import { useCurrentPath } from '@/lib/location';
import { type UnsentKey, changeUnsent, useUnsent } from '@/lib/storage';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import type { InferRequestType, InferResponseType } from 'hono/client';

import type { Attachment } from './attachments';
import { sendOnce } from './chat-requests';
import { call, client } from './client';
import { openConversation } from './conversation-stream';
import { chatKeys } from './conversations';
import type { ModelChoice } from './models';
import { settleMessage } from './unsent-message';

type Summary = InferResponseType<
  (typeof client.conversations)[':id']['$get'],
  200
>;

export type Fork = Summary['forks'][number];

export type Origin = NonNullable<Summary['origin']>;

export type Side = Summary['sides'][number];

export type BranchRequest = InferRequestType<
  (typeof client.conversations)[':id']['branches']['$post']
>['json'];

function editKey(
  id: number | undefined,
  entryId: number | undefined
): UnsentKey<string | undefined> {
  return { empty: undefined, name: `edit:${id}:${entryId}` };
}

export function useUnsentEdit(id?: number, entryId?: number) {
  return useUnsent(editKey(id, entryId));
}

export function startEdit(id: number, entryId: number, text: string) {
  changeUnsent(editKey(id, entryId), (current) => current ?? text);
}

export function useBranch(id: number) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const currentPath = useCurrentPath();

  return useMutation({
    mutationFn: async (json: BranchRequest) => {
      const branch = await sendOnce(
        `branch:${id}`,
        JSON.stringify(json),
        [],
        (requestId) =>
          call(
            client.conversations[':id'].branches.$post({
              json: { ...json, requestId },
              param: { id: String(id) },
            })
          )
      );

      return branch.id;
    },
    onMutate: currentPath,
    onSuccess: async (branch, json, from) => {
      if (currentPath() === from) {
        await navigate({
          params: { id: branch },
          state: { write: json.kind === 'fork' ? Date.now() : undefined },
          to: '/c/$id',
        });
      }

      if (json.kind === 'edit') {
        changeUnsent(editKey(id, json.entryId), (current) =>
          current?.trim() === json.content ? undefined : current
        );
      }

      await queryClient.invalidateQueries({ queryKey: chatKeys.all });
    },
  });
}
export function useStartSide(id: number) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      after,
      attachments,
      content,
      model,
    }: {
      after: number;
      attachments: Attachment[];
      content: string;
      model: ModelChoice | undefined;
      skill: string | undefined;
      text: string;
    }) => {
      const side = await sendOnce(
        `side:${after}`,
        content,
        attachments,
        (requestId) =>
          call(
            client.conversations[':id'].branches.$post({
              json: {
                attachments,
                content,
                entryId: after,
                kind: 'side',
                model,
                requestId,
              },
              param: { id: String(id) },
            })
          )
      );

      await openConversation(queryClient, side.id);

      return side.id;
    },
    onSuccess: (_, { after, attachments, skill, text }) => {
      settleMessage(`side:${after}`, { attachments, content: text, skill });

      return queryClient.invalidateQueries({ queryKey: chatKeys.all });
    },
  });
}
