import {
  type DataTag,
  type NetworkMode,
  type QueryClient,
  type QueryKey,
  type UseMutationResult,
  hashKey,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

import { fieldMessage } from './client';

export function invalidateAll(queryClient: QueryClient, queryKeys: QueryKey[]) {
  return Promise.all(
    queryKeys.map((queryKey) => queryClient.invalidateQueries({ queryKey }))
  );
}

function useMounted() {
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;

    return () => {
      mounted.current = false;
    };
  }, []);

  return mounted;
}

export function useRefreshMutation<T = void, R = unknown>(
  mutationFn: (value: T) => Promise<R>,
  {
    fieldStatuses = [],
    gcTime,
    invalidate = [],
    networkMode,
    onSuccess,
    scope,
    set,
  }: {
    fieldStatuses?: readonly number[];
    gcTime?: number;
    invalidate?: QueryKey[];
    networkMode?: NetworkMode;
    onSuccess?: (result: R, queryClient: QueryClient, value: T) => unknown;
    scope?: string;
    set?: DataTag<QueryKey, NoInfer<R>, Error>;
  }
) {
  const queryClient = useQueryClient();
  const mounted = useMounted();
  const serial = scope ?? (set && hashKey(set));

  return useMutation({
    gcTime,
    networkMode,
    meta: {
      shown: (error) =>
        mounted.current && fieldMessage(error, fieldStatuses) !== undefined,
    },
    mutationFn,
    onSuccess: async (result, value) => {
      if (set) {
        await queryClient.cancelQueries({ exact: true, queryKey: set });
        queryClient.setQueryData(set, result);
      }

      return onSuccess?.(result, queryClient, value);
    },
    onSettled: () => invalidateAll(queryClient, invalidate),
    scope: serial === undefined ? undefined : { id: serial },
  });
}

export function useOneAtATime<R, E, T, C>(
  mutation: UseMutationResult<R, E, T, C>
): UseMutationResult<R, E, T, C> {
  const sending = useRef(false);

  const settled =
    mutation.status === 'pending' ? undefined : mutation.submittedAt;

  useEffect(() => {
    if (settled !== undefined) {
      sending.current = false;
    }
  }, [settled]);

  const mutate: typeof mutation.mutate = (...change) => {
    if (!sending.current) {
      sending.current = true;
      mutation.mutate(...change);
    }
  };

  return { ...mutation, mutate };
}

export function useOptimisticMutation<T, Data>({
  invalidate,
  mutationFn,
  queryKey,
  scope,
  update,
}: {
  invalidate?: QueryKey[];
  mutationFn: (value: T) => Promise<unknown>;
  queryKey: DataTag<QueryKey, Data, Error>;
  scope?: string;
  update: (current: Data | undefined, value: T) => Data | undefined;
}) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn,
    mutationKey: queryKey,
    onMutate: async (value) => {
      const alone = queryClient.isMutating({ mutationKey: queryKey }) === 1;
      const previous = queryClient.getQueryData<Data>(queryKey);

      const written = queryClient.setQueryData<Data>(queryKey, (current) =>
        update(current, value)
      );

      await queryClient.cancelQueries({ queryKey });

      return alone ? { previous, written } : undefined;
    },
    onError: (_error, _value, change) => {
      if (change && queryClient.getQueryData(queryKey) === change.written) {
        queryClient.setQueryData<Data>(queryKey, change.previous);
      }
    },
    onSettled: () =>
      queryClient.isMutating({ mutationKey: queryKey }) === 1
        ? invalidateAll(queryClient, invalidate ?? [queryKey])
        : undefined,
    scope: scope === undefined ? undefined : { id: scope },
  });
}
