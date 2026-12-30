import type {
  QueryClient,
  QueryExecuteOptions,
  QueryKey,
} from '@tanstack/react-query';

const READY_WAIT_MS = 300;

export function loadOnce<T, Key extends QueryKey>(
  queryClient: QueryClient,
  options: QueryExecuteOptions<T, Error, T, T, Key>
) {
  return queryClient.query({ ...options, staleTime: 'static' });
}

export async function readySoon(
  work: Promise<unknown>[],
  wait = READY_WAIT_MS
) {
  await Promise.race([
    Promise.allSettled(work),
    new Promise((resolve) => setTimeout(resolve, wait)),
  ]);
}
