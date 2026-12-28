import {
  type ConversationSort,
  conversationsQueryOptions,
  pinned,
  recent,
} from './conversations';
import { lastPreferences, preferencesQueryOptions } from './preferences';
import { queryClient } from './query-client';

async function loadChatSort() {
  const { chatSort } = await queryClient
    .query({ ...preferencesQueryOptions, staleTime: 'static' })
    .catch(lastPreferences);

  return chatSort;
}

function loadLists(sort: ConversationSort) {
  return Promise.allSettled([
    queryClient.infiniteQuery(conversationsQueryOptions(recent, sort)),
    queryClient.infiniteQuery(conversationsQueryOptions(pinned, sort)),
  ]);
}

export async function loadSidebar() {
  const last = lastPreferences().chatSort;
  const lists = loadLists(last);
  const sort = await loadChatSort();

  await (sort === last ? lists : loadLists(sort));
}

export async function loadProjectChats(id: number) {
  await queryClient.infiniteQuery({
    ...conversationsQueryOptions({ project: id }, await loadChatSort()),
    staleTime: 'static',
  });
}
