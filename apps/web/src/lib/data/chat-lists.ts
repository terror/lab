import {
  type ConversationSort,
  conversationsQueryOptions,
  pinned,
  recent,
} from './conversations';
import { lastPreferences, preferencesQueryOptions } from './preferences';
import { queryClient } from './query-client';
import { loadOnce } from './ready';
import { chatPeopleQueryOptions, sharedChatsQueryOptions } from './sharing';

async function loadChatSort() {
  const { chatSort } = await loadOnce(queryClient, {
    ...preferencesQueryOptions,
    retry: false,
  }).catch(lastPreferences);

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

function loadShared() {
  return Promise.allSettled([
    queryClient.query({ ...chatPeopleQueryOptions, retry: false }),
    queryClient.infiniteQuery({ ...sharedChatsQueryOptions, retry: false }),
  ]);
}

export async function loadSidebar() {
  const last = lastPreferences().chatSort;
  const lists = loadLists(last);
  const shared = loadShared();
  const sort = await loadChatSort();

  await (sort === last ? lists : loadLists(sort));
  await shared;
}

export async function loadProjectChats(id: number) {
  await queryClient.infiniteQuery({
    ...conversationsQueryOptions({ project: id }, await loadChatSort()),
    staleTime: 'static',
  });
}
