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
    .query({ ...preferencesQueryOptions, retry: false, staleTime: 'static' })
    .catch(lastPreferences);

  return chatSort;
}

function loadLists(sort: ConversationSort) {
  return Promise.allSettled(
    [recent, pinned].map((scope) =>
      queryClient.infiniteQuery({
        ...conversationsQueryOptions(scope, sort),
        retry: false,
      })
    )
  );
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
