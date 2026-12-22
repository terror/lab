import { type Call, callStatus } from '@/components/chat/tool-steps';
import {
  type ToolProgress,
  toolRenderer,
  type ToolResult,
} from '@/components/tools';
import { cheerFor } from '@/lib/chat/cheer';
import { type Step, worked } from '@/lib/chat/spans';
import type { Span } from '@/lib/chat/transcript';
import { plural } from '@/lib/format';
import { awaitsUser } from '@lab/server/schemas';

export type Results = ReadonlyMap<string, ToolResult>;

export type Progress = ReadonlyMap<string, ToolProgress>;

export type Retry = { at: number; error: string };

const MAX_TALLIES = 3;

const MAX_FACTS = 2;

export function tallies(done: readonly Call[]) {
  const counts = new Map<string, number>();

  for (const { name } of done) {
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }

  return [...counts]
    .flatMap(([name, count]) => {
      const tally = toolRenderer(name).tally;

      return tally ? [tally(count)] : [];
    })
    .slice(0, MAX_TALLIES);
}

export function countdown({ at }: Retry, now: number | undefined) {
  if (now === undefined) {
    return undefined;
  }

  const seconds = Math.ceil((at - now) / 1_000);

  return seconds > 0 ? `in ${seconds}s` : 'now';
}

export function facts(calls: readonly Call[], results: Results) {
  const statuses = calls.map(({ id }) => callStatus(results.get(id), false));

  const yielded = (kind: 'file' | 'source') =>
    calls.filter(
      ({ name }, index) =>
        statuses[index] === 'done' && toolRenderer(name).yields === kind
    );

  const failed = statuses.filter((status) => status === 'failed').length;

  const stopped = statuses.filter((status) => status === 'stopped').length;

  const files = yielded('file');

  const sources = yielded('source').length;

  const found = [
    { count: sources, label: plural(sources, 'source'), rank: 3 },
    {
      count: files.length,
      label: plural(files.length, 'file'),
      rank: 2,
      target: files[0]?.id,
    },
    { count: failed, label: `${failed} failed`, rank: 0, tone: 'error' },
    { count: stopped, label: `${stopped} stopped`, rank: 1 },
  ] as const;

  const kept = new Set(
    found
      .filter(({ count }) => count > 0)
      .toSorted((first, second) => first.rank - second.rank)
      .slice(0, MAX_FACTS)
  );

  return found.filter((fact) => kept.has(fact));
}

export function callsOf(steps: readonly Step[]) {
  return steps.flatMap((step) => (step.kind === 'tool' ? [step.call] : []));
}

const cheers = {
  done: 'run.done',
  idle: undefined,
  proud: 'run.proud',
} as const;

export function cheerOf(
  steps: readonly Step[],
  span: Span | undefined,
  results: Results
) {
  const calls = callsOf(steps);

  return cheers[cheerFor(worked(span, calls, results) ?? 0, calls.length)];
}

export function asks(
  steps: readonly Step[],
  progress: Progress,
  results: Results
) {
  const current = callsOf(steps).findLast(({ id }) => !results.has(id));

  return (
    current !== undefined &&
    awaitsUser(current.name, progress.get(current.id)?.details)
  );
}
