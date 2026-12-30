import { undoToast } from '@/lib/feel/notify';
import { plural } from '@/lib/format';
import { useCurrentPath } from '@/lib/location';
import { conversationTitle } from '@lab/protocol/chats';
import {
  queryOptions,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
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

const trashable = {
  conversation: client.conversations[':id'],
  project: client.projects[':id'],
};

async function moveToTrash({ id, kind }: TrashRef) {
  await call(trashable[kind].$delete({ param: { id: String(id) } }));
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
  const { chats, failed } = await call(client.trash.$delete());

  clearDrafts({ chats });

  if (failed > 0) {
    throw new Error(
      `Couldn’t delete ${plural(failed, 'item')}. Try again later.`
    );
  }
}

const trashedQueryKeys = [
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

export function useMoveToTrash(
  item: TrashRef,
  isInside: (path: string) => boolean
) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const currentPath = useCurrentPath();

  const undo = useMutation({
    mutationFn: async ({
      back,
      trashed,
    }: {
      back?: string;
      trashed: TrashRef;
    }) => {
      await restoreFromTrash(trashed);
      await invalidateAll(queryClient, trashedQueryKeys);

      if (back) {
        await navigate({ href: back });
      }
    },
  });

  return useMutation({
    mutationFn: () => moveToTrash(item),
    onSuccess: async () => {
      const path = currentPath();
      const back = isInside(path) ? path : undefined;

      undoToast(`${trashKinds[item.kind].label} moved to Trash.`, () =>
        undo.mutate({ back, trashed: item })
      );

      if (back) {
        await navigate({ to: '/' });
      }

      await invalidateAll(queryClient, trashedQueryKeys);
    },
  });
}
