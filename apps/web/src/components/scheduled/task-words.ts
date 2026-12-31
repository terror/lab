import type { ScheduledTask, TaskRun } from '@/lib/data/schedules';
import { untilRun } from '@/lib/time';
import { assertNever } from '@lab/protocol/assert';
import { onceAt } from '@lab/protocol/schedules';

export const tellOptions = [
  { label: 'Every run', value: 'every' },
  { label: 'Only changes', value: 'changes' },
] as const;

export function isDone({ cron, enabled, lastRunAt, nextRunAt }: ScheduledTask) {
  return (
    enabled && !nextRunAt && lastRunAt !== null && onceAt(cron) !== undefined
  );
}

export function taskSchedule(task: ScheduledTask, now: number) {
  if (!task.enabled) {
    return `${task.description}\u00a0· Paused`;
  }

  if (isDone(task) && !task.lastError) {
    return `${task.description}\u00a0· Done`;
  }

  if (!task.nextRunAt) {
    return task.description;
  }

  return `${task.description}\u00a0· Next run ${untilRun(task.nextRunAt, now)}`;
}

function folds(first: TaskRun, run: TaskRun) {
  if (first.status !== run.status) {
    return false;
  }

  switch (run.status) {
    case 'done':
    case 'running':
      return false;
    case 'failed':
    case 'skipped':
      return first.text === run.text;
    case 'quiet':
      return true;
    default:
      return assertNever(run);
  }
}

export function runGroups(runs: readonly TaskRun[]) {
  const groups: [TaskRun, ...TaskRun[]][] = [];

  for (const run of runs) {
    const last = groups.at(-1);

    if (last && folds(last[0], run)) {
      last.push(run);
    } else {
      groups.push([run]);
    }
  }

  return groups;
}

export function noRuns({ enabled, lastRunAt, nextRunAt }: ScheduledTask) {
  if (lastRunAt) {
    return 'Earlier runs weren’t kept. The next one shows here.';
  }

  return enabled && nextRunAt
    ? `First run ${untilRun(nextRunAt)}`
    : 'No runs yet';
}
