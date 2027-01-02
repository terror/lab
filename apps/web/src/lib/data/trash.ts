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
import { chatKeys } from './conversations';
import { clearDraft } from './drafts';
import { libraryQueryKey } from './library';
import {
  invalidateAll,
  useOptimisticMutation,
  useRefreshMutation,
} from './mutations';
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

export async function moveToTrash({ id, kind }: TrashRef) {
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

export const trashedQueryKeys = [
  trashQueryKey,
  chatKeys.all,
  libraryQueryKey,
  projectsQueryOptions.queryKey,
  schedulesQueryOptions.queryKey,
];

export function useTrashAction<T>(mutationFn: (value: T) => Promise<void>) {
  return useRefreshMutation(mutationFn, { invalidate: trashedQueryKeys });
}

export function useDeleteForever() {
  return useOptimisticMutation({
    invalidate: trashedQueryKeys,
    mutationFn: deleteForever,
    queryKey: trashQueryOptions.queryKey,
    update: (items, { id, kind }) =>
      items?.filter((item) => item.id !== id || item.kind !== kind),
  });
}

export function useTrashedToast() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const undo = useMutation({
    mutationFn: async ({
      back,
      trashed,
    }: {
      back?: string;
      trashed: TrashRef[];
    }) => {
      const results = await Promise.allSettled(trashed.map(restoreFromTrash));

      await invalidateAll(queryClient, trashedQueryKeys);

      const failed = results.find((result) => result.status === 'rejected');

      if (failed) {
        throw failed.reason;
      }

      if (back) {
        await navigate({ href: back });
      }
    },
  });

  return (message: string, trashed: TrashRef[], back?: string) =>
    undoToast(message, () => undo.mutate({ back, trashed }));
}

export function useMoveToTrash(
  item: TrashRef,
  isInside: (path: string) => boolean
) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const currentPath = useCurrentPath();
  const toast = useTrashedToast();

  return useMutation({
    mutationFn: () => moveToTrash(item),
    onSuccess: async () => {
      const path = currentPath();
      const back = isInside(path) ? path : undefined;

      toast(`${trashKinds[item.kind].label} moved to Trash.`, [item], back);

      if (back) {
        await navigate({ to: '/' });
      }

      await invalidateAll(queryClient, trashedQueryKeys);
    },
  });
}
