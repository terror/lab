import { notifyError } from '@/lib/feel/notify';
import { MutationCache, QueryClient } from '@tanstack/react-query';

declare module '@tanstack/react-query' {
  interface Register {
    mutationMeta: {
      background?: boolean;
      shown?: (error: Error) => boolean;
    };
  }
}

export function createQueryClient() {
  return new QueryClient({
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
