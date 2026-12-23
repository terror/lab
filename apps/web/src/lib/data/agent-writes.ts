import type { QueryClient } from '@tanstack/react-query';

import { connectorsQueryOptions } from './connectors';
import { conversationsQueryKey } from './conversations';
import { libraryQueryKey } from './library';
import { memoryQueryOptions } from './memory';
import { invalidateAll } from './mutations';
import { preferencesQueryOptions } from './preferences';
import { projectsQueryOptions } from './projects';
import { schedulesQueryOptions } from './schedules';
import { skillsQueryOptions } from './skills';
import { trashQueryKey } from './trash';
import { usageQueryKey } from './usage';

const agentWritable = [
  conversationsQueryKey,
  trashQueryKey,
  connectorsQueryOptions.queryKey,
  memoryQueryOptions.queryKey,
  libraryQueryKey,
  preferencesQueryOptions.queryKey,
  projectsQueryOptions.queryKey,
  schedulesQueryOptions.queryKey,
  skillsQueryOptions.queryKey,
  usageQueryKey,
];

export function refreshAgentWrites(queryClient: QueryClient) {
  return invalidateAll(queryClient, agentWritable);
}
