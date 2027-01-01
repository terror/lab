import { notifyError } from '@/lib/feel/notify';
import { retryCall } from '@lab/sdk/call';
import { MutationCache, QueryClient } from '@tanstack/react-query';

declare module '@tanstack/react-query' {
  interface Register {
    mutationMeta: {
      background?: boolean;
      shown?: (error: Error) => boolean;
    };
  }
}

const FRESH_MS = 5_000;

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        networkMode: 'offlineFirst',
        retry: retryCall,
        staleTime: FRESH_MS,
      },
    },
    mutationCache: new MutationCache({
      onError: (error, _variables, _context, { meta }) => {
        if (!meta?.background && !meta?.shown?.(error)) {
          notifyError(error.message);
        }
      },
    }),
  });
}

export const queryClient = createQueryClient();
