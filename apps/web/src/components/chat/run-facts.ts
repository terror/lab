import { cheerFor } from '@/components/chat/cheer';
import type { Backoff } from '@/components/chat/run-phase';
import { type Step, worked } from '@/components/chat/spans';
import { toolRenderer } from '@/components/tools';
import { waitsOnYou } from '@/lib/chat/approvals';
import type { Call } from '@/lib/chat/parts';
import type { Span } from '@/lib/chat/rows';
import type { Progress, Results } from '@/lib/chat/tool-results';
import { readArgs } from '@lab/protocol/details';
import { asksQuestion } from '@lab/protocol/tools';

export function countdown({ at }: Backoff, now: number) {
  const seconds = Math.ceil((at - now) / 1_000);

  return seconds > 0 ? `in ${seconds}s` : undefined;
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
    open.find(({ id: callId, name }) =>
      waitsOnYou({ callId, name }, progress.get(callId)?.details)
    ) ?? open.at(-1)
  );
}

export function workOf(call: Call | undefined) {
  return call ? toolRenderer(call.name).work : 'thinking';
}

export function questionOf(
  steps: readonly Step[],
  progress: Progress,
  results: Results
) {
  const current = currentCall(callsOf(steps), progress, results);

  return current && asksQuestion(current.name) ? current.id : undefined;
}

export function updatesApp(
  app: string,
  steps: readonly Step[],
  results: Results
) {
  return callsOf(steps).some(
    ({ arguments: args, id, name }) =>
      name === 'artifact_update' &&
      readArgs(name, args).id === app &&
      !results.has(id)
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
    waitsOnYou(
      { callId: current.id, name: current.name },
      progress.get(current.id)?.details
    )
  );
}
