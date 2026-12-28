import { defaultPreferences } from '@lab/protocol/preferences';

import { conversationsQueryOptions, pinned, recent } from './conversations';
import { preferencesQueryOptions } from './preferences';
import { queryClient } from './query-client';

async function loadChatSort() {
  const { chatSort } = await queryClient
    .query({ ...preferencesQueryOptions, staleTime: 'static' })
    .catch(() => defaultPreferences);

  return chatSort;
}

export async function loadSidebar() {
  const sort = await loadChatSort();

  await Promise.allSettled([
    queryClient.infiniteQuery(conversationsQueryOptions(recent, sort)),
    queryClient.infiniteQuery(conversationsQueryOptions(pinned, sort)),
  ]);
}

export async function loadProjectChats(id: number) {
  await queryClient.infiniteQuery({
    ...conversationsQueryOptions({ project: id }, await loadChatSort()),
    staleTime: 'static',
  });
}
