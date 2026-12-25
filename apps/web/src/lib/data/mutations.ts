import {
  type QueryClient,
  type QueryKey,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import { useCallback, useEffect, useRef } from 'react';
import { toast } from 'sonner';

export function invalidateAll(queryClient: QueryClient, queryKeys: QueryKey[]) {
  return Promise.all(
    queryKeys.map((queryKey) => queryClient.invalidateQueries({ queryKey }))
  );
}

export function useLateError() {
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;

    return () => {
      mounted.current = false;
    };
  }, []);

  return useCallback((error: Error) => {
    if (!mounted.current) {
      toast.error(error.message);
    }
  }, []);
}

export function useRefreshMutation<T = void, R = unknown>(
  mutationFn: (value: T) => Promise<R>,
  {
    inlineError,
    invalidate = [],
    onError,
    onSuccess,
    scope,
    set,
  }: {
    inlineError?: boolean;
    invalidate?: QueryKey[];
    onError?: (error: Error) => void;
    onSuccess?: (result: R, queryClient: QueryClient, value: T) => unknown;
    scope?: string;
    set?: QueryKey;
  }
) {
  const queryClient = useQueryClient();
  const lateError = useLateError();

  return useMutation({
    meta: { inlineError },
    mutationFn,
    onError: (error) => {
      onError?.(error);

      if (inlineError) {
        lateError(error);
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
    scope: scope === undefined ? undefined : { id: scope },
  });
}
