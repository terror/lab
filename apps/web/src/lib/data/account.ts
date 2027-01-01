import { clearStored, setStorageUser } from '@/lib/storage';
import { type QueryClient, hashKey } from '@tanstack/react-query';

import { appendDraft } from './drafts';
import { takeFirstRequest } from './first-request';
import { resetHints } from './hints';
import { loadedVersionQueryOptions } from './version';

const loadedVersion = hashKey(loadedVersionQueryOptions.queryKey);

let account: string | undefined;

function forgetCached(queryClient: QueryClient) {
  queryClient.getMutationCache().clear();

  queryClient.removeQueries({
    predicate: ({ queryHash }) => queryHash !== loadedVersion,
  });
}

export function enterAccount(id: string, queryClient: QueryClient) {
  setStorageUser(id);

  const request = takeFirstRequest();

  if (request) {
    appendDraft('new', request);
  }

  if (account !== undefined && account !== id) {
    forgetCached(queryClient);
    resetHints();
  }

  account = id;
}

export function leaveAccount(queryClient: QueryClient) {
  clearStored();
  forgetCached(queryClient);
}
