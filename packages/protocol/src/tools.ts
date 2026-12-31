import { type ToolName, isToolName, readApproval } from './details';

type ToolPolicy = {
  kind: 'app' | 'links' | 'other' | 'question';
  outside: boolean;
  withheld: boolean;
};

export const toolPolicy: Record<ToolName, ToolPolicy> = {
  artifact_arrange: { kind: 'other', outside: false, withheld: true },
  artifact_copy: { kind: 'other', outside: false, withheld: true },
  artifact_create: { kind: 'app', outside: false, withheld: false },
  artifact_delete: { kind: 'other', outside: false, withheld: true },
  artifact_home: { kind: 'other', outside: false, withheld: true },
  artifact_list: { kind: 'other', outside: true, withheld: true },
  artifact_move: { kind: 'other', outside: false, withheld: true },
  artifact_read: { kind: 'other', outside: true, withheld: false },
  artifact_rename: { kind: 'other', outside: false, withheld: true },
  artifact_restore: { kind: 'other', outside: false, withheld: true },
  artifact_share: { kind: 'other', outside: false, withheld: true },
  artifact_source_add: { kind: 'other', outside: true, withheld: true },
  artifact_source_remove: { kind: 'other', outside: false, withheld: true },
  artifact_state_read: { kind: 'other', outside: true, withheld: false },
  artifact_state_update: { kind: 'other', outside: false, withheld: false },
  artifact_update: { kind: 'app', outside: false, withheld: false },
  artifact_versions: { kind: 'other', outside: true, withheld: true },
  ask_user: { kind: 'question', outside: false, withheld: false },
  changelog_search: { kind: 'other', outside: false, withheld: false },
  chat_delete: { kind: 'other', outside: false, withheld: true },
  chat_fork: { kind: 'other', outside: false, withheld: true },
  chat_move: { kind: 'other', outside: false, withheld: true },
  chat_pin: { kind: 'other', outside: false, withheld: true },
  chat_read: { kind: 'other', outside: true, withheld: false },
  chat_rename: { kind: 'other', outside: false, withheld: true },
  chat_share: { kind: 'other', outside: false, withheld: true },
  chat_search: { kind: 'other', outside: true, withheld: false },
  codemode: { kind: 'other', outside: true, withheld: false },
  computer_move: { kind: 'other', outside: false, withheld: false },
  connector_add: { kind: 'other', outside: true, withheld: false },
  connector_list: { kind: 'other', outside: true, withheld: false },
  connector_remove: { kind: 'other', outside: false, withheld: false },
  connector_update: { kind: 'other', outside: true, withheld: false },
  delegate: { kind: 'other', outside: true, withheld: false },
  directions: { kind: 'other', outside: true, withheld: false },
  docs_read: { kind: 'other', outside: false, withheld: false },
  forget: { kind: 'other', outside: false, withheld: true },
  image_generate: { kind: 'other', outside: false, withheld: false },
  image_show: { kind: 'other', outside: true, withheld: false },
  library_read: { kind: 'other', outside: true, withheld: false },
  library_search: { kind: 'other', outside: true, withheld: false },
  location_ask: { kind: 'question', outside: false, withheld: false },
  map_show: { kind: 'other', outside: false, withheld: false },
  memory_read: { kind: 'other', outside: false, withheld: false },
  memory_update: { kind: 'other', outside: false, withheld: true },
  place_search: { kind: 'links', outside: true, withheld: false },
  plan_update: { kind: 'other', outside: false, withheld: false },
  preferences_update: { kind: 'other', outside: false, withheld: true },
  project_create: { kind: 'other', outside: false, withheld: false },
  project_delete: { kind: 'other', outside: false, withheld: true },
  project_file_add: { kind: 'other', outside: false, withheld: true },
  project_file_delete: { kind: 'other', outside: false, withheld: true },
  project_file_list: { kind: 'other', outside: true, withheld: false },
  project_file_read: { kind: 'other', outside: true, withheld: false },
  project_list: { kind: 'other', outside: false, withheld: false },
  project_update: { kind: 'other', outside: false, withheld: false },
  remember: { kind: 'other', outside: false, withheld: true },
  sandbox_edit: { kind: 'other', outside: false, withheld: false },
  sandbox_exec: { kind: 'other', outside: true, withheld: false },
  sandbox_list: { kind: 'other', outside: true, withheld: false },
  sandbox_read: { kind: 'other', outside: true, withheld: false },
  sandbox_save: { kind: 'other', outside: false, withheld: false },
  sandbox_search: { kind: 'other', outside: true, withheld: false },
  sandbox_upload: { kind: 'other', outside: false, withheld: false },
  sandbox_write: { kind: 'other', outside: false, withheld: false },
  schedule_create: { kind: 'other', outside: false, withheld: false },
  schedule_delete: { kind: 'other', outside: false, withheld: false },
  schedule_list: { kind: 'other', outside: false, withheld: false },
  schedule_run: { kind: 'other', outside: false, withheld: false },
  schedule_runs: { kind: 'other', outside: true, withheld: true },
  schedule_unchanged: { kind: 'other', outside: false, withheld: false },
  schedule_update: { kind: 'other', outside: false, withheld: false },
  skill_create: { kind: 'other', outside: false, withheld: false },
  skill_delete: { kind: 'other', outside: false, withheld: false },
  skill_read: { kind: 'other', outside: false, withheld: false },
  skill_update: { kind: 'other', outside: false, withheld: false },
  tool_output_read: { kind: 'other', outside: true, withheld: false },
  trash_empty: { kind: 'other', outside: false, withheld: true },
  trash_list: { kind: 'other', outside: true, withheld: false },
  trash_purge: { kind: 'other', outside: false, withheld: false },
  trash_restore: { kind: 'other', outside: false, withheld: true },
  web_fetch: { kind: 'links', outside: true, withheld: false },
  web_search: { kind: 'links', outside: true, withheld: false },
};

function kindOf(name: string) {
  return isToolName(name) ? toolPolicy[name].kind : undefined;
}

export function asksQuestion(name: string) {
  return kindOf(name) === 'question';
}

export function findsLinks(name: string) {
  return kindOf(name) === 'links';
}

export function writesApp(name: string) {
  return kindOf(name) === 'app';
}

export function awaitsUser(name: string, value: unknown) {
  const request = readApproval(value);

  return (
    asksQuestion(name) ||
    (request !== undefined && request.decision === undefined)
  );
}
