import type { ComputerPlace, ScheduledTask } from '@lab/protocol/details';
import { onceAt, scheduleWords } from '@lab/protocol/schedules';

import type { SavedTask } from './answers';
import type { ScheduleInput } from './service';

export function line(task: ScheduledTask) {
  const waits =
    onceAt(task.cron) && task.lastRunAt ? 'already ran' : 'not scheduled';

  const state = task.enabled ? `next run ${task.nextRunAt ?? waits}` : 'paused';

  const facts = [
    task.cron,
    task.timezone,
    state,
    ...(task.quiet ? ['tells the user only about changes'] : []),
    ...(task.computer === 'mac' ? ["runs on the user's Mac"] : []),
    ...(task.agent ? ['made by a coding agent'] : []),
  ];

  return `[${task.id}] ${task.title}: ${task.description} (${facts.join(', ')})`;
}

export function moment(time: string, timeZone: string) {
  return new Intl.DateTimeFormat('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone,
  })
    .format(new Date(time))
    .replace('\u202f', ' ');
}

export function nextTime({
  enabled,
  lastRunAt,
  nextRunAt,
  timezone: timeZone,
}: SavedTask) {
  if (nextRunAt === null) {
    const passed = lastRunAt === null ? 'Missed' : 'Done';

    return enabled ? passed : 'Paused';
  }

  return moment(nextRunAt, timeZone);
}

const computerWords: Record<ComputerPlace, string> = {
  cloud: 'Runs on Lab’s computer',
  mac: 'Runs on your Mac, while the Lab app is open on it',
};

const quietWords = 'Tells you only when something changes';

type Fact = (task: ScheduleInput) => string | undefined;

// What a person reads before they approve a task. Every field needs words here,
// or a reason to leave it out.
const createdWords: Record<keyof ScheduleInput, Fact | undefined> = {
  cron: ({ cron, description, timezone }) =>
    scheduleWords(cron, timezone) ?? `${description} (${cron}, ${timezone})`,
  quiet: ({ quiet }) => (quiet ? quietWords : undefined),
  computer: ({ computer }) =>
    computer === 'mac' ? computerWords.mac : undefined,
  prompt: ({ prompt }) => prompt,
  // The schedule says these.
  description: undefined,
  timezone: undefined,
  // The request is named after it.
  title: undefined,
};

type Change = (
  change: Partial<ScheduleInput>,
  next: Next
) => string | undefined;

type Next = Pick<ScheduleInput, 'cron' | 'timezone'>;

const changedWords: Record<keyof ScheduleInput, Change | undefined> = {
  title: ({ title }) => (title === undefined ? undefined : `Name: ${title}`),
  description: ({ description }) =>
    description === undefined ? undefined : `Description: ${description}`,
  cron: ({ cron, timezone }, next) =>
    cron === undefined && timezone === undefined
      ? undefined
      : `Schedule: ${scheduleWords(next.cron, next.timezone) ?? `${next.cron}, ${next.timezone}`}`,
  // The schedule says it.
  timezone: undefined,
  quiet: ({ quiet }) => {
    if (quiet === undefined) {
      return undefined;
    }

    return quiet ? quietWords : 'Tells you about every run';
  },
  computer: ({ computer }) => (computer ? computerWords[computer] : undefined),
  prompt: ({ prompt }) =>
    prompt === undefined ? undefined : `Prompt: ${prompt}`,
};

export function createdSummary(task: ScheduleInput) {
  return Object.values(createdWords).flatMap((words) => words?.(task) ?? []);
}

export function changedSummary(change: Partial<ScheduleInput>, next: Next) {
  return Object.values(changedWords).flatMap(
    (words) => words?.(change, next) ?? []
  );
}
