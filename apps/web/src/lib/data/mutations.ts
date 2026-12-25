import {
  type QueryClient,
  type QueryKey,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { toast } from 'sonner';

export function invalidateAll(queryClient: QueryClient, queryKeys: QueryKey[]) {
  return Promise.all(
    queryKeys.map((queryKey) => queryClient.invalidateQueries({ queryKey }))
  );
}

export function useRefreshMutation<T = void, R = unknown>(
  mutationFn: (value: T) => Promise<R>,
  {
    inlineError,
    invalidate = [],
    onSuccess,
    set,
  }: {
    inlineError?: boolean;
    invalidate?: QueryKey[];
    onSuccess?: (result: R, queryClient: QueryClient, value: T) => unknown;
    set?: QueryKey;
  }
) {
  const queryClient = useQueryClient();
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;

    return () => {
      mounted.current = false;
    };
  }, []);

  return useMutation({
    meta: { inlineError },
    mutationFn,
    onError: (error) => {
      if (inlineError && !mounted.current) {
        toast.error(error.message);
      }
    },
    onSuccess: async (result, value) => {
      if (set) {
        await queryClient.cancelQueries({ exact: true, queryKey: set });
        queryClient.setQueryData(set, result);
      }

      return onSuccess?.(result, queryClient, value);
    },
    onSettled: () => invalidateAll(queryClient, invalidate),
  });
}
