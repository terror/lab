import { undoToast } from '@/lib/feel/notify';
import { queryOptions } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';
import { z } from 'zod';

import { call, client } from './client';
import { useRefreshMutation } from './mutations';

export type Usage = InferResponseType<typeof client.usage.$get, 200>;

export const usageRange = ['usage-range', z.number().int(), 30] as const;

export const USAGE_YEAR = 365;

export const usageQueryKey = ['usage'];

export function usageQueryOptions(days: number) {
  return queryOptions({
    queryKey: [...usageQueryKey, days],
    queryFn: ({ signal }) =>
      call(
        client.usage.$get(
          { query: { days: String(days) } },
          { init: { signal } }
        )
      ),
  });
}

export type Budget = InferResponseType<typeof client.usage.budget.$get, 200>;

export const budgetQueryOptions = queryOptions({
  queryKey: [...usageQueryKey, 'budget'],
  queryFn: ({ signal }) =>
    call(client.usage.budget.$get(undefined, { init: { signal } })),
  refetchInterval: 300_000,
});

function setBudget(limit: number | null) {
  return call(client.usage.budget.$put({ json: { limit } }));
}

export function useBudgetSave(fieldStatuses?: readonly number[]) {
  return useRefreshMutation(setBudget, {
    fieldStatuses,
    set: budgetQueryOptions.queryKey,
  });
}

export function useRemoveBudget() {
  const restore = useBudgetSave();

  return useRefreshMutation<number>(() => setBudget(null), {
    onSuccess: (_, _queryClient, previous) =>
      undoToast('Budget removed.', () => restore.mutate(previous)),
    set: budgetQueryOptions.queryKey,
  });
}

export function budgetLevel({ limit, spent }: Pick<Budget, 'limit' | 'spent'>) {
  if (limit === null) {
    return undefined;
  }

  if (spent >= limit) {
    return 'over';
  }

  return spent >= limit * 0.8 ? 'near' : undefined;
}
