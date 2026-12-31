import { QueryClient } from '@tanstack/react-query';

import { onServerChange } from './server';

export const queryClient = new QueryClient();

onServerChange(() => queryClient.clear());
