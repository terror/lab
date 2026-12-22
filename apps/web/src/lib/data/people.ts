import { queryOptions } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';

import { call, client } from './client';
import { useRefreshMutation } from './mutations';

type PeopleState = InferResponseType<typeof client.people.$get, 200>;

export type Person = PeopleState['people'][number];

export type Invite = PeopleState['invites'][number];

export const peopleQueryOptions = queryOptions({
  queryKey: ['people'],
  queryFn: ({ signal }) =>
    call(client.people.$get(undefined, { init: { signal } })),
});

export function invitePerson(email: string) {
  return call(client.people.invites.$post({ json: { email } }));
}

export function restoreInvite(email: string) {
  return call(client.people.invites.$post({ json: { email, send: false } }));
}

export function emailInvite(id: number) {
  return call(
    client.people.invites[':id'].email.$post({ param: { id: String(id) } })
  );
}

export function cancelInvite(id: number) {
  return call(
    client.people.invites[':id'].$delete({ param: { id: String(id) } })
  );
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

export function setLimit({ id, limit }: { id: string; limit: number }) {
  return call(client.people[':id'].$patch({ json: { limit }, param: { id } }));
}

export function usePeopleUpdate<T, R extends PeopleState>(
  mutationFn: (value: T) => Promise<R>,
  inlineError = false
) {
  return useRefreshMutation(mutationFn, {
    inlineError,
    set: peopleQueryOptions.queryKey,
  });
}
