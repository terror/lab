import { keepPreviousData, useQuery } from '@tanstack/react-query';

import { useProjects } from './chats';
import { call, client } from './client';
import { searchGroups } from './search-groups';

export function useSearch(query: string) {
  const projects = useProjects();

  const profile = useQuery({
    queryKey: ['profile'],
    queryFn: ({ signal }) =>
      call(client.profile.$get(undefined, { init: { signal } })),
    staleTime: Infinity,
  });

  const results = useQuery({
    placeholderData: keepPreviousData,
    queryKey: ['search', query],
    queryFn: ({ signal }) =>
      call(client.search.$get({ query: { q: query } }, { init: { signal } })),
  });

  return {
    failed: results.isError,
    groups: searchGroups(query, {
      admin: profile.data?.admin === true,
      projectNames: new Map(
        (projects.data ?? []).map(({ id, name }) => [id, name])
      ),
      results: results.data,
    }),
    pending: results.isPending || results.isPlaceholderData,
    retry: () => void results.refetch(),
  };
}
