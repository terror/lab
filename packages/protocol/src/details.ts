import {
  type Properties,
  type Static,
  type Validator,
  arr,
  bool,
  compile,
  int,
  nullable,
  num,
  obj,
  oneOf,
  opt,
  str,
  union,
} from '@earendil-works/pi-schema';

import { PLAN_STATUSES } from './plan';
import { settings } from './preferences';

export const ANSWER_LENGTH = 1_000;

export const ARTIFACT_ID_CHARACTERS = '[a-z0-9-]';

export const ARTIFACT_ID_LENGTH = 40;

export const ARTIFACT_TITLE_LENGTH = 100;

export const APPROVED = 'approved';

export const DENIED = 'denied';

export const computerPlaces = ['cloud', 'mac'] as const;

export type ComputerPlace = (typeof computerPlaces)[number];

export const libraryKinds = ['file', 'image'] as const;

export type LibraryKind = (typeof libraryKinds)[number];

export const runStatuses = [
  'done',
  'failed',
  'quiet',
  'running',
  'skipped',
] as const;

export type RunStatus = (typeof runStatuses)[number];

export const travelModes = ['bicycle', 'drive', 'walk'] as const;

export type TravelMode = (typeof travelModes)[number];

export const trashKinds = ['conversation', 'project'] as const;

export type TrashKind = (typeof trashKinds)[number];

function details<const P extends Properties>(properties: P) {
  return compile(record(properties));
}

function record<const P extends Properties>(properties: P) {
  return obj(properties, { open: true });
}

const approvalFields = {
  action: str(),
  decision: opt(oneOf([APPROVED, DENIED])),
  summary: arr(str()),
  tool: opt(record({ connector: int(), name: str() })),
};

const approval = record(approvalFields);

const scriptApproval = record({ ...approvalFields, callId: str() });

const change = record({
  date: str(),
  number: int(),
  title: str(),
});

const chat = record({ id: int(), pinned: bool(), title: nullable(str()) });

const chatMatch = record({
  id: int(),
  snippet: str(),
  title: nullable(str()),
  updatedAt: str(),
});

const connector = record({
  enabled: bool(),
  error: nullable(str()),
  host: opt(str()),
  id: int(),
  name: str(),
  status: str(),
  tools: int(),
});

const libraryEntry = record({
  chat: nullable(str()),
  createdAt: str(),
  id: int(),
  kind: oneOf(libraryKinds),
  name: str(),
  size: int(),
});

const passage = {
  end: opt(int()),
  passage: opt(str()),
  start: opt(int()),
  total: opt(int()),
};

const place = record({
  address: str(),
  area: opt(str()),
  distance: opt(num()),
  here: opt(bool()),
  hours: opt(str()),
  id: str(),
  latitude: num(),
  longitude: num(),
  name: str(),
  website: opt(str()),
});

const project = record({
  id: int(),
  instructions: opt(str()),
  name: str(),
});

const range = { end: int(), start: int(), total: int() };

const savedFields = {
  libraryId: opt(int()),
  mimeType: str(),
  name: str(),
  size: int(),
  uploadId: str(),
};

const savedFile = record(savedFields);

const skill = record({
  createdAt: num(),
  description: str(),
  id: str(),
  instructions: str(),
  name: str(),
  updatedAt: num(),
});

const task = record({
  conversationId: nullable(int()),
  cron: str(),
  description: str(),
  enabled: bool(),
  id: int(),
  lastError: opt(nullable(str())),
  lastRunAt: nullable(str()),
  nextRunAt: nullable(str()),
  prompt: str(),
  quiet: opt(bool()),
  computer: opt(nullable(oneOf(computerPlaces))),
  timezone: str(),
  title: str(),
});

const toolIssue = record({
  keyword: str(),
  message: str(),
  path: arr(union([num(), str()])),
});

const toolError = record({
  issues: arr(toolIssue),
  kind: oneOf([
    'aborted',
    'blocked',
    'failed',
    'interrupted',
    'invalid',
    'unavailable',
  ]),
  message: str(),
});

const trashEntry = record({
  deletedAt: str(),
  id: int(),
  kind: oneOf(trashKinds),
  title: nullable(str()),
});

const onComputer = { computer: opt(oneOf(computerPlaces)) };

const changesComputer = { ...onComputer, asking: opt(bool()) };

const written = record({
  ...changesComputer,
  path: opt(str()),
  size: opt(int()),
});

const saved = compile(savedFile);

const validators = {
  artifact_arrange: details({
    apps: arr(record({ id: str(), title: str() })),
  }),
  artifact_copy: details({ chat: int(), id: str(), title: str() }),
  artifact_create: details({
    id: str(),
    kit: opt(int()),
    size: opt(int()),
    title: str(),
    version: int(),
  }),
  artifact_delete: details({ app: record({ id: str(), title: str() }) }),
  artifact_home: details({ id: str(), shown: bool(), title: str() }),
  artifact_list: details({
    apps: arr(record({ chat: int(), id: str(), title: str() })),
    count: int(),
  }),
  artifact_move: details({
    id: str(),
    project: nullable(str()),
    title: str(),
  }),
  artifact_read: details({ id: str(), title: str(), version: int() }),
  artifact_rename: details({ id: str(), title: str() }),
  artifact_restore: details({ id: str(), title: str(), version: int() }),
  artifact_share: details({
    app: record({ id: str(), people: arr(str()), title: str() }),
  }),
  artifact_source_add: details({
    source: opt(
      record({
        app: str(),
        host: str(),
        id: str(),
        minutes: int(),
        name: str(),
      })
    ),
  }),
  artifact_source_remove: details({ id: str(), name: str(), title: str() }),
  artifact_state_read: details({ id: str(), keys: int(), title: str() }),
  artifact_state_update: details({ id: str(), key: str(), title: str() }),
  artifact_update: details({
    content: opt(str()),
    id: str(),
    kit: opt(int()),
    size: opt(int()),
    title: str(),
    version: int(),
  }),
  artifact_versions: details({ count: int(), id: str(), title: str() }),
  ask_user: details({
    answer: opt(str()),
    options: arr(str()),
    question: str(),
  }),
  changelog_search: details({ changes: arr(change), count: int() }),
  chat_delete: details({ chat }),
  chat_fork: details({ chat }),
  chat_move: details({
    chat: record({ id: int(), title: nullable(str()) }),
    project: nullable(project),
  }),
  chat_pin: details({ chat }),
  chat_read: details({
    ...range,
    id: int(),
    passage: str(),
    title: nullable(str()),
  }),
  chat_rename: details({ chat }),
  chat_share: details({ chat, people: arr(str()) }),
  chat_search: details({ count: int(), matches: arr(chatMatch) }),
  codemode: details({
    approvals: opt(arr(scriptApproval)),
    calls: opt(
      arr(
        record({
          args: str(),
          id: int(),
          name: str(),
          status: oneOf(['cancelled', 'error', 'ok', 'running']),
        })
      )
    ),
  }),
  computer_move: details({
    ...changesComputer,
    files: opt(arr(str())),
    moved: opt(bool()),
  }),
  connector_add: details({ connector }),
  connector_list: details({ connectors: arr(connector), count: int() }),
  connector_remove: details({ connector }),
  connector_update: details({ connector }),
  delegate: details({
    subagents: arr(
      record({
        id: opt(int()),
        status: oneOf(['done', 'failed', 'running']),
        summary: opt(str()),
        title: str(),
      })
    ),
  }),
  directions: details({
    distance: num(),
    duration: num(),
    line: arr(arr(num())),
    mode: oneOf(travelModes),
    places: arr(place),
  }),
  docs_read: details({
    pages: arr(record({ path: str(), title: str() })),
    title: opt(str()),
  }),
  forget: details({ id: str(), text: opt(str()) }),
  image_generate: saved,
  image_show: details({ ...savedFields, domain: str() }),
  location_ask: details({ answer: opt(str()), place: opt(place) }),
  library_read: details({ ...passage, id: int(), name: opt(str()) }),
  library_search: details({ count: int(), entries: opt(arr(libraryEntry)) }),
  map_show: details({ places: arr(place) }),
  memory_read: details({ details: opt(str()), id: str(), text: str() }),
  memory_update: details({ id: str(), text: str() }),
  place_search: details({
    count: int(),
    near: opt(str()),
    places: arr(place),
  }),
  plan_update: details({
    steps: arr(record({ status: oneOf(PLAN_STATUSES), text: str() })),
  }),
  preferences_update: details({ change: settings, preferences: opt(settings) }),
  project_create: details({ project }),
  project_delete: details({ chats: opt(int()), project }),
  project_file_add: details({
    file: record({ id: int(), name: str() }),
    project,
  }),
  project_file_delete: details({
    file: record({ id: int(), name: str() }),
    project,
  }),
  project_file_list: details({
    count: int(),
    files: arr(record({ id: int(), name: str() })),
  }),
  project_file_read: details({ ...passage, id: int(), name: opt(str()) }),
  project_list: details({ count: int(), projects: arr(project) }),
  project_update: details({ project }),
  remember: details({ id: str(), text: opt(str()) }),
  sandbox_edit: compile(written),
  sandbox_exec: details({
    ...changesComputer,
    durationMs: opt(num()),
    exitCode: opt(int()),
  }),
  sandbox_list: details({ ...onComputer, path: str() }),
  sandbox_read: details({
    ...onComputer,
    ...passage,
    path: str(),
    size: opt(int()),
  }),
  sandbox_save: details({ ...onComputer, ...savedFields }),
  sandbox_search: details({ ...onComputer, count: int(), path: str() }),
  sandbox_upload: compile(written),
  sandbox_write: compile(written),
  schedule_create: details({ task }),
  schedule_delete: details({ task }),
  schedule_list: details({ count: int(), tasks: arr(task) }),
  schedule_run: details({ task }),
  schedule_runs: details({
    count: int(),
    runs: arr(record({ startedAt: str(), status: oneOf(runStatuses) })),
    title: str(),
  }),
  schedule_unchanged: details({ note: str() }),
  schedule_update: details({ task }),
  skill_create: compile(skill),
  skill_delete: compile(skill),
  skill_read: compile(skill),
  skill_update: compile(skill),
  tool_output_read: details(range),
  trash_empty: details({ items: arr(trashEntry) }),
  trash_list: details({ count: int(), items: arr(trashEntry) }),
  trash_purge: details({ item: trashEntry }),
  trash_restore: details({ item: trashEntry }),
  web_fetch: details({
    domain: opt(str()),
    end: opt(int()),
    passage: opt(str()),
    start: opt(int()),
    title: opt(str()),
    total: opt(int()),
    url: opt(str()),
  }),
  web_search: details({
    count: opt(int()),
    results: arr(
      record({
        domain: opt(str()),
        published: opt(nullable(str())),
        snippet: opt(str()),
        title: str(),
        url: str(),
      })
    ),
  }),
};

export type ToolName = keyof typeof validators;

type Details = {
  [Name in ToolName]: (typeof validators)[Name] extends Validator<infer T>
    ? T
    : never;
};

export type ToolDetails<Name extends ToolName> = Details[Name];

type ShownArgs = {
  artifact_create: 'content' | 'id' | 'test' | 'title';
  artifact_home: 'shown';
  artifact_list: 'query';
  artifact_share: 'shared';
  artifact_update: 'content' | 'id' | 'test' | 'title';
  ask_user: 'options' | 'question';
  changelog_search: 'query';
  chat_pin: 'pinned';
  chat_search: 'query';
  chat_share: 'shared';
  codemode: 'code';
  computer_move: 'to';
  delegate: 'tasks';
  image_generate: 'images';
  library_search: 'query';
  memory_update: 'text';
  place_search: 'near' | 'query';
  plan_update: 'steps';
  remember: 'text';
  sandbox_edit: 'edits' | 'path';
  sandbox_exec: 'command';
  sandbox_list: 'path';
  sandbox_read: 'path';
  sandbox_search: 'glob' | 'pattern';
  sandbox_upload: 'path';
  sandbox_write: 'content' | 'path';
  web_search: 'query';
};

export type ShownArg<Name extends ToolName> = Name extends keyof ShownArgs
  ? ShownArgs[Name]
  : never;

type RetiredArg<Name extends ToolName> = Name extends `sandbox_${string}`
  ? 'computer'
  : never;

export type ToolArgs<Name extends ToolName> = Name extends ToolName
  ? Record<RetiredArg<Name> | ShownArg<Name>, unknown>
  : never;

export function readArgs<Name extends ToolName>(
  _name: Name,
  args: Record<string, unknown>
) {
  return args as ToolArgs<Name>;
}

export type Approval = Static<typeof approval>;

export type ApprovalDetails = { approval: Approval };

export type ApprovalRequest = Omit<Approval, 'decision'>;

export type ScriptApproval = Static<typeof scriptApproval>;

export type ChatSummary = Static<typeof chat>;

export type LibraryEntry = Static<typeof libraryEntry>;

export type SavedFile = Omit<Static<typeof savedFile>, 'libraryId'>;

export type ScheduledTask = Static<typeof task>;

export type ToolError = Static<typeof toolError>;

export type ToolErrorKind = ToolError['kind'];

export type ToolIssue = Static<typeof toolIssue>;

export type TrashEntry = Static<typeof trashEntry>;

export type FailureDetails = { approval?: Approval; error: ToolError };

export type StoredDetails<Name extends ToolName> =
  | ApprovalDetails
  | FailureDetails
  | (ToolDetails<Name> & { approval?: Approval });

export function isToolName(name: string): name is ToolName {
  return Object.hasOwn(validators, name);
}

export const toolNames = Object.keys(validators).filter(isToolName);

export const appWriters: ReadonlySet<string> = new Set<ToolName>([
  'artifact_create',
  'artifact_update',
]);

function read<T>({ check }: Validator<T>, value: unknown) {
  return check(value) ? value : undefined;
}

const known: { [Name in ToolName]: Validator<Details[Name]> } = validators;

export function readDetails<Name extends ToolName>(name: Name, value: unknown) {
  return read(known[name], value);
}

const shown = details({ images: arr(savedFile) });

export function readConnectorImages(value: unknown) {
  return read(shown, value)?.images ?? [];
}

export function readSavedFiles(name: string, value: unknown) {
  if (!isToolName(name)) {
    return readConnectorImages(value);
  }

  const file = read(saved, value);

  return file ? [file] : [];
}

const approved = details({ approval });

export function readApproval(value: unknown) {
  return read(approved, value)?.approval;
}

const failed = details({ error: toolError });

export function readError(value: unknown) {
  return read(failed, value)?.error;
}

const questions: ReadonlySet<string> = new Set<ToolName>([
  'ask_user',
  'location_ask',
]);

export function asksQuestion(name: string) {
  return questions.has(name);
}

export function awaitsUser(name: string, value: unknown) {
  const request = readApproval(value);

  return (
    asksQuestion(name) ||
    (request !== undefined && request.decision === undefined)
  );
}
