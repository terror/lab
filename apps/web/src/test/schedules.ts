import type { ScheduledTask } from '@/lib/data/schedules';

import { stubFetch } from './helpers';

export function scheduledTask(
  change: Partial<ScheduledTask> = {}
): ScheduledTask {
  return {
    agent: null,
    computer: null,
    conversationId: null,
    cron: '0 9 * * *',
    description: 'bar',
    enabled: true,
    failure: null,
    id: 1,
    lastError: null,
    lastRunAt: null,
    latestEntryId: null,
    nextRunAt: null,
    prompt: 'baz',
    quiet: false,
    running: false,
    timezone: 'UTC',
    title: 'foo',
    trashedChatId: null,
    unread: false,
    ...change,
  };
}

export function stubSchedules(
  tasks: ScheduledTask[],
  others: Record<string, unknown> = {}
) {
  const responses: Record<string, unknown> = {
    '/api/schedules': { tasks },
    ...others,
  };

  return stubFetch(async ({ pathname }) => {
    const response = await responses[pathname];

    return response instanceof Response
      ? response
      : Response.json(response ?? { default: null, models: [] });
  });
}
