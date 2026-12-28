import { useQuery } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';

import { call, client } from './client';

export type Milestone = NonNullable<
  InferResponseType<typeof client.milestones.$get, 200>['milestone']
>;

export function useMilestone() {
  const { data } = useQuery({
    queryKey: ['milestones'],
    staleTime: 60_000,
    queryFn: async ({ signal }) =>
      (await call(client.milestones.$get(undefined, { init: { signal } })))
        .milestone,
  });

  return data ?? null;
}
