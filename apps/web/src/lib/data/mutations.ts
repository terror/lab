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

export function useRefreshMutation<T = void, R = unknown>(
  mutationFn: (value: T) => Promise<R>,
  {
    fieldStatuses = [],
    invalidate = [],
    onSuccess,
    scope,
    set,
  }: {
    fieldStatuses?: readonly number[];
    invalidate?: QueryKey[];
    onSuccess?: (result: R, queryClient: QueryClient, value: T) => unknown;
    scope?: string;
    set?: DataTag<QueryKey, NoInfer<R>, Error>;
  }
) {
  const queryClient = useQueryClient();
  const mounted = useMounted();
  const serial = scope ?? (set && hashKey(set));

  return useMutation({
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
