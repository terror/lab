import { cheerFor } from '@/components/chat/cheer';
import type { Backoff } from '@/components/chat/run-phase';
import { type Step, worked } from '@/components/chat/spans';
import { toolRenderer } from '@/components/tools';
import { approvalsOf, undecided } from '@/lib/chat/approvals';
import type { Call } from '@/lib/chat/parts';
import type { Span } from '@/lib/chat/rows';
import type { Progress, Results } from '@/lib/chat/tool-results';
import { type ScriptApproval, readArgs } from '@lab/protocol/details';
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

export type Ask =
  | { approval: ScriptApproval; call: Call; kind: 'approval' }
  | { call: Call; kind: 'question' };

function askFor(call: Call, progress: Progress): Ask | undefined {
  const { id: callId, name } = call;

  const [approval] = undecided(
    approvalsOf({ callId, name }, progress.get(callId)?.details)
  );

  if (approval) {
    return { approval, call, kind: 'approval' };
  }

  return asksQuestion(name) ? { call, kind: 'question' } : undefined;
}

export function currentCall(
  calls: readonly Call[],
  progress: Progress,
  results: Results
) {
  const open = calls.filter(({ id }) => !results.has(id));

  return open.find((call) => askFor(call, progress)) ?? open.at(-1);
}

export function askOf(
  calls: readonly Call[],
  progress: Progress,
  results: Results
) {
  const current = currentCall(calls, progress, results);

  return current && askFor(current, progress);
}

export function workOf(call: Call | undefined) {
  return call ? toolRenderer(call.name).work : 'thinking';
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
