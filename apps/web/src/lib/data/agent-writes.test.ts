import { QueryClient } from '@tanstack/react-query';
import { expect, test, vi } from 'vitest';

import { refreshAgentWrites } from './agent-writes';

test('a finished run refreshes every query it can change', async () => {
  const queryClient = new QueryClient();

  const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

  await refreshAgentWrites(queryClient);

  expect(invalidate.mock.calls.map(([filters]) => filters?.queryKey)).toEqual([
    ['conversations'],
    ['trash'],
    ['connectors'],
    ['memory'],
    ['library'],
    ['preferences'],
    ['projects'],
    ['project-files'],
    ['schedules'],
    ['skills'],
    ['usage'],
  ]);
});
