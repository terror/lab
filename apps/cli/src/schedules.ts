import type { Command, Commands } from './command';
import { numbered, table, time } from './format';
import { call } from './lab';

function turned(enabled: boolean): Command['run'] {
  return async ({ args: [id = ''], lab }) => {
    const api = await lab.api();

    const { task } = await call(
      api.schedules[':id'].$patch({
        json: { enabled },
        param: { id: String(numbered(id)) },
      })
    );

    return `${enabled ? 'Resumed' : 'Paused'} ${task.title}`;
  };
}

export const schedules = {
  schedules: {
    run: async ({ lab }) => {
      const api = await lab.api();

      const { tasks } = await call(api.schedules.$get());

      return table(
        ['Task', 'Title', 'When', 'Next'],
        tasks.map(({ description, id, nextRunAt, timezone, title }) => [
          String(id),
          title,
          description,
          nextRunAt ? time(nextRunAt, timezone) : 'Paused',
        ]),
        'No scheduled tasks yet'
      );
    },
    summary: 'See your scheduled tasks',
  },
  'schedules run TASK': {
    run: async ({ args: [id = ''], lab }) => {
      const api = await lab.api();

      const { task } = await call(
        api.schedules[':id'].run.$post({ param: { id: String(numbered(id)) } })
      );

      return `Started ${task.title}`;
    },
    summary: 'Run a scheduled task now',
  },
  'schedules pause TASK': {
    run: turned(false),
    summary: 'Pause a scheduled task',
  },
  'schedules resume TASK': {
    run: turned(true),
    summary: 'Resume a paused task',
  },
} satisfies Commands;
