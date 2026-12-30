import { conversationTitle } from '@lab/protocol/chats';
import {
  queryOptions,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';
import { Folder, type LucideIcon, MessageSquare } from 'lucide-react';

import { call, client } from './client';
import { conversationsQueryKey } from './conversations';
import { clearDraft } from './drafts';
import { libraryQueryKey } from './library';
import { invalidateAll, useRefreshMutation } from './mutations';
import { projectsQueryOptions } from './projects';
import { schedulesQueryOptions } from './schedules';

export type TrashItem = InferResponseType<
  typeof client.trash.$get,
  200
>['items'][number];

type TrashRef = Pick<TrashItem, 'id' | 'kind'>;

export const trashKinds: Record<
  TrashItem['kind'],
  {
    description: string;
    icon: LucideIcon;
    label: string;
    name: (title?: string | null) => string;
  }
> = {
  conversation: {
    description:
      'It will be permanently deleted. Any apps made in it stay in your Library. This can’t be undone.',
    icon: MessageSquare,
    label: 'Chat',
    name: conversationTitle,
  },
  project: {
    description:
      'Its chats, files, and memories will be permanently deleted too. Any apps made in it stay in your Library. This can’t be undone.',
    icon: Folder,
    label: 'Project',
    name: (title) => title ?? 'Untitled project',
  },
};

export const trashQueryKey = ['trash'];

export const trashQueryOptions = queryOptions({
  queryKey: trashQueryKey,
  queryFn: async ({ signal }) =>
    (await call(client.trash.$get(undefined, { init: { signal } }))).items,
});

function param({ id, kind }: TrashRef) {
  return { param: { id: String(id), kind } };
}

export async function restoreFromTrash(item: TrashRef) {
  await call(client.trash[':kind'][':id'].restore.$post(param(item)));
}

function clearDrafts({ chats }: { chats: number[] }) {
  for (const chat of chats) {
    clearDraft(chat);
  }
}

async function deleteForever(item: TrashRef) {
  clearDrafts(await call(client.trash[':kind'][':id'].$delete(param(item))));
}

export async function emptyTrash() {
  clearDrafts(await call(client.trash.$delete()));
}

export const trashedQueryKeys = [
  trashQueryKey,
  conversationsQueryKey,
  libraryQueryKey,
  projectsQueryOptions.queryKey,
  schedulesQueryOptions.queryKey,
];

export function useTrashAction<T>(mutationFn: (value: T) => Promise<void>) {
  return useRefreshMutation(mutationFn, { invalidate: trashedQueryKeys });
}

export function useDeleteForever() {
  const queryClient = useQueryClient();
  const mutationKey = [...trashQueryKey, 'delete'];

  return useMutation({
    mutationFn: deleteForever,
    mutationKey,
    onMutate: async ({ id, kind }: TrashRef) => {
      const { queryKey } = trashQueryOptions;

      await queryClient.cancelQueries({ queryKey });

      queryClient.setQueryData(queryKey, (items) =>
        items?.filter((item) => item.id !== id || item.kind !== kind)
      );
    },
    onSettled: () =>
      queryClient.isMutating({ mutationKey }) === 1
        ? invalidateAll(queryClient, trashedQueryKeys)
        : undefined,
  });
}

export function useUndoTrash() {
  const queryClient = useQueryClient();

  const restore = useMutation({
    mutationFn: async ({
      item,
      restored,
    }: {
      item: TrashRef;
      restored?: () => Promise<void>;
    }) => {
      await restoreFromTrash(item);
      await invalidateAll(queryClient, trashedQueryKeys);
      await restored?.();
    },
  });

  return (item: TrashRef, restored?: () => Promise<void>) =>
    restore.mutate({ item, restored });
}
