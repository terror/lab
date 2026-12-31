import { undoToast } from '@/lib/feel/notify';
import { queryOptions } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';

import { call, client } from './client';
import { type SaveOptions, useRefreshMutation } from './mutations';

type PeopleState = InferResponseType<typeof client.people.$get, 200>;

export type Person = PeopleState['people'][number];

export type Invite = PeopleState['invites'][number];

export type RemovedPerson = PeopleState['removed'][number];

export const peopleQueryOptions = queryOptions({
  queryKey: ['people'],
  queryFn: ({ signal }) =>
    call(client.people.$get(undefined, { init: { signal } })),
});

export function invitePerson(email: string) {
  return call(client.people.invites.$post({ json: { email } }));
}

export function signInLinkQueryOptions(email: string) {
  return queryOptions({
    gcTime: 0,
    queryKey: ['sign-in-link', email],
    queryFn: async () => {
      const { link } = await call(
        client.people.links.$post({ json: { email } })
      );

      return link;
    },
    refetchOnReconnect: false,
    refetchOnWindowFocus: false,
    staleTime: Infinity,
  });
}

export function setSuspended({
  id,
  suspended,
}: {
  id: string;
  suspended: boolean;
}) {
  return call(
    client.people[':id'].$patch({ json: { suspended }, param: { id } })
  );
}

export function setRemoved({ id, removed }: { id: string; removed: boolean }) {
  return call(
    client.people[':id'].$patch({ json: { removed }, param: { id } })
  );
}

export function deletePerson(id: string) {
  return call(client.people[':id'].$delete({ param: { id } }));
}

export function setLimit({ id, limit }: { id: string; limit: number }) {
  return call(client.people[':id'].$patch({ json: { limit }, param: { id } }));
}

export function usePeopleUpdate<T, F extends string = never>(
  mutationFn: (value: T) => Promise<PeopleState>,
  options: SaveOptions<T, F> = {}
) {
  return useRefreshMutation(mutationFn, {
    ...options,
    set: peopleQueryOptions.queryKey,
  });
}

export function useCancelInvite() {
  const restore = usePeopleUpdate(invitePerson);

  return useRefreshMutation(
    ({ id }: Invite) =>
      call(client.people.invites[':id'].$delete({ param: { id: String(id) } })),
    {
      onSuccess: (_, _queryClient, { email }) =>
        undoToast('Invite canceled.', () => restore.mutate(email)),
      set: peopleQueryOptions.queryKey,
    }
  );
}
