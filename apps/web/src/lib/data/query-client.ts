import { notifyError } from '@/lib/feel/notify';
import { MutationCache, QueryClient } from '@tanstack/react-query';
import { DetailedError } from 'hono/client';

declare module '@tanstack/react-query' {
  interface Register {
    mutationMeta: {
      background?: boolean;
      shown?: (error: Error) => boolean;
    };
  }
}

const FRESH_MS = 5_000;

const RETRIES = 3;

function permanent({ cause }: Error) {
  if (!(cause instanceof DetailedError)) {
    return false;
  }

  const status = Number(cause.statusCode);

  return status >= 400 && status < 500 && status !== 429;
}

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        networkMode: 'offlineFirst',
        retry: (failures, error) => failures < RETRIES && !permanent(error),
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
