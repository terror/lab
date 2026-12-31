import {
  type DataTag,
  type QueryClient,
  type QueryKey,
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

export type SaveOptions<T, F extends string = never> = {
  fields?: Record<F, readonly number[]>;
  onSaved?: (value: T) => void;
};

export function useRefreshMutation<
  T = void,
  R = unknown,
  F extends string = never,
>(
  mutationFn: (value: T) => Promise<R>,
  {
    fields,
    invalidate = [],
    mutationKey,
    onSaved,
    onSuccess,
    scope,
    set,
  }: SaveOptions<T, F> & {
    invalidate?: QueryKey[];
    mutationKey?: QueryKey;
    onSuccess?: (result: R, queryClient: QueryClient, value: T) => unknown;
    scope?: string;
    set?: DataTag<QueryKey, NoInfer<R>, Error>;
  } = {}
) {
  const queryClient = useQueryClient();
  const mounted = useMounted();
  const serial = scope ?? (set && hashKey(set));

  const mutation = useMutation({
    meta: {
      shown: (error) =>
        mounted.current &&
        Object.values<readonly number[]>(fields ?? {}).some(
          (statuses) => fieldMessage(error, statuses) !== undefined
        ),
    },
    mutationFn,
    mutationKey,
    onSuccess: async (result, value) => {
      if (set) {
        await queryClient.cancelQueries({ exact: true, queryKey: set });
        queryClient.setQueryData(set, result);
      }

      return onSuccess?.(result, queryClient, value);
    },
    onSettled: async (_, error, value) => {
      await invalidateAll(queryClient, invalidate);

      if (!error) {
        onSaved?.(value);
      }
    },
    scope: serial === undefined ? undefined : { id: serial },
  });

  return {
    ...mutation,
    fieldError: (field: F) =>
      fieldMessage(mutation.error, fields?.[field] ?? []),
  };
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
      queryClient.setQueryData<Data>(queryKey, (current) =>
        update(current, value)
      );

      await queryClient.cancelQueries({ queryKey });
    },
    onSettled: () =>
      queryClient.isMutating({ mutationKey: queryKey }) === 1
        ? invalidateAll(queryClient, invalidate ?? [queryKey])
        : undefined,
    scope: scope === undefined ? undefined : { id: scope },
  });
}
