import { retryCall } from '@lab/sdk/call';
import { QueryClient } from '@tanstack/react-query';

import { onServerChange } from './server';

export const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: retryCall } },
});

onServerChange(() => queryClient.clear());
