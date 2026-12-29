import { useCurrentPath } from '@/lib/location';
import { settleUnsent, useUnsent } from '@/lib/storage';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import type { InferRequestType, InferResponseType } from 'hono/client';

import { sendOnce } from './chat-requests';
import { call, client } from './client';
import { conversationsQueryKey } from './conversations';

type Summary = InferResponseType<
  (typeof client.conversations)[':id']['$get'],
  200
>;

export type Fork = Summary['forks'][number];

export type Origin = NonNullable<Summary['origin']>;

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
        settleUnsent(editKey(id, json.entryId), json.content);
      }

      await queryClient.invalidateQueries({ queryKey: conversationsQueryKey });
    },
  });
}
