import { callStatus } from '@/components/chat/tool-steps';
import { toolRenderer } from '@/components/tools';
import { cheerFor } from '@/lib/chat/cheer';
import type { Call } from '@/lib/chat/parts';
import type { Span } from '@/lib/chat/rows';
import { type Step, worked } from '@/lib/chat/spans';
import type { Progress, Results } from '@/lib/chat/tool-results';
import { plural } from '@/lib/format';
import { awaitsUser, type ToolName } from '@lab/protocol/details';

export type Backoff = { at: number; error: string };

const MAX_FACTS = 2;

export function countdown({ at }: Backoff, now: number | undefined) {
  if (now === undefined) {
    return undefined;
  }

  const seconds = Math.ceil((at - now) / 1_000);

  return seconds > 0 ? `in ${seconds}s` : undefined;
}

export function facts(calls: readonly Call[], results: Results) {
  const statuses = calls.map(({ id }) => callStatus(results.get(id), false));

  const yielded = (kind: 'app' | 'file' | 'source') =>
    calls.filter(
      ({ name }, index) =>
        statuses[index] === 'done' && toolRenderer(name).yields === kind
    );

  const failed = statuses.filter((status) => status === 'failed').length;

  const stopped = statuses.filter((status) => status === 'stopped').length;

  const apps = yielded('app');

  const files = yielded('file');

  const sources = yielded('source').length;

  const found = [
    { count: sources, label: plural(sources, 'source'), rank: 3 },
    {
      count: apps.length,
      label: plural(apps.length, 'app'),
      rank: 2,
      target: apps[0]?.id,
    },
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

export function currentCall(
  calls: readonly Call[],
  progress: Progress,
  results: Results
) {
  const open = calls.filter(({ id }) => !results.has(id));

  return (
    open.find(({ id, name }) => awaitsUser(name, progress.get(id)?.details)) ??
    open.at(-1)
  );
}

const work = {
  artifact_create: 'writing',
  artifact_read: 'searching',
  artifact_update: 'writing',
  chat_read: 'searching',
  chat_search: 'searching',
  codemode: 'running',
  directions: 'searching',
  image_generate: 'painting',
  library_read: 'searching',
  library_search: 'searching',
  place_search: 'searching',
  project_file_read: 'searching',
  sandbox_edit: 'writing',
  sandbox_exec: 'running',
  sandbox_list: 'searching',
  sandbox_read: 'searching',
  sandbox_search: 'searching',
  sandbox_write: 'writing',
  web_fetch: 'searching',
  web_search: 'searching',
} as const satisfies Partial<Record<ToolName, string>>;

const works = new Map<string, (typeof work)[keyof typeof work]>(
  Object.entries(work)
);

export function workOf(call: Call | undefined) {
  return (call && works.get(call.name)) ?? 'thinking';
}

export function questionOf(
  steps: readonly Step[],
  progress: Progress,
  results: Results
) {
  const current = currentCall(callsOf(steps), progress, results);

  return current?.name === 'ask_user' || current?.name === 'location_ask'
    ? current.id
    : undefined;
}

export function updatesApp(
  app: string,
  steps: readonly Step[],
  results: Results
) {
  return callsOf(steps).some(
    ({ arguments: args, id, name }) =>
      name === 'artifact_update' && args.id === app && !results.has(id)
  );
}

export function asks(
  steps: readonly Step[],
  progress: Progress,
  results: Results
) {
  const current = currentCall(callsOf(steps), progress, results);

  return (
    current !== undefined &&
    awaitsUser(current.name, progress.get(current.id)?.details)
  );
}
