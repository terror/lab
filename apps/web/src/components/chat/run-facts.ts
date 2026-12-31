import { waitsOnYou } from '@/lib/chat/approvals';
import { cheerFor } from '@/lib/chat/cheer';
import type { Call } from '@/lib/chat/parts';
import type { Span } from '@/lib/chat/rows';
import type { Backoff } from '@/lib/chat/run-phase';
import { type Step, worked } from '@/lib/chat/spans';
import type { Progress, Results } from '@/lib/chat/tool-results';
import { type ToolName, isToolName, readArgs } from '@lab/protocol/details';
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

type Work = 'painting' | 'running' | 'searching' | 'thinking' | 'writing';

const work: Record<ToolName, Work> = {
  artifact_arrange: 'thinking',
  artifact_copy: 'writing',
  artifact_create: 'writing',
  artifact_delete: 'thinking',
  artifact_home: 'thinking',
  artifact_list: 'searching',
  artifact_move: 'thinking',
  artifact_read: 'searching',
  artifact_rename: 'thinking',
  artifact_restore: 'writing',
  artifact_share: 'thinking',
  artifact_source_add: 'searching',
  artifact_source_remove: 'thinking',
  artifact_state_read: 'thinking',
  artifact_state_update: 'writing',
  artifact_update: 'writing',
  artifact_versions: 'searching',
  ask_user: 'thinking',
  changelog_search: 'searching',
  chat_delete: 'thinking',
  chat_fork: 'thinking',
  chat_move: 'thinking',
  chat_pin: 'thinking',
  chat_read: 'searching',
  chat_rename: 'thinking',
  chat_share: 'thinking',
  chat_search: 'searching',
  codemode: 'running',
  computer_move: 'thinking',
  connector_add: 'thinking',
  connector_list: 'thinking',
  connector_remove: 'thinking',
  connector_update: 'thinking',
  delegate: 'thinking',
  directions: 'searching',
  docs_read: 'searching',
  forget: 'thinking',
  image_generate: 'painting',
  image_show: 'searching',
  library_read: 'searching',
  library_search: 'searching',
  location_ask: 'thinking',
  map_show: 'thinking',
  memory_read: 'thinking',
  memory_update: 'thinking',
  place_search: 'searching',
  plan_update: 'thinking',
  preferences_update: 'thinking',
  project_create: 'thinking',
  project_delete: 'thinking',
  project_file_add: 'thinking',
  project_file_delete: 'thinking',
  project_file_list: 'searching',
  project_file_read: 'searching',
  project_list: 'thinking',
  project_update: 'thinking',
  remember: 'thinking',
  sandbox_edit: 'writing',
  sandbox_exec: 'running',
  sandbox_list: 'searching',
  sandbox_read: 'searching',
  sandbox_save: 'thinking',
  sandbox_search: 'searching',
  sandbox_upload: 'thinking',
  sandbox_write: 'writing',
  schedule_create: 'thinking',
  schedule_delete: 'thinking',
  schedule_list: 'thinking',
  schedule_run: 'thinking',
  schedule_runs: 'thinking',
  schedule_unchanged: 'thinking',
  schedule_update: 'thinking',
  skill_create: 'thinking',
  skill_delete: 'thinking',
  skill_read: 'thinking',
  skill_update: 'thinking',
  tool_output_read: 'thinking',
  trash_empty: 'thinking',
  trash_list: 'thinking',
  trash_purge: 'thinking',
  trash_restore: 'thinking',
  web_fetch: 'searching',
  web_search: 'searching',
};

export function workOf(call: Call | undefined): Work {
  return call && isToolName(call.name) ? work[call.name] : 'thinking';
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
