import type { ToolName } from '@lab/protocol/details';
import {
  CHANGELOG_SEARCH_LIMIT,
  CHAT_LIST_LIMIT,
  CHAT_READ_LENGTH,
  FILE_READ_LENGTH,
} from '@lab/protocol/lengths';

import saving from './notes/saving.jinja' with { type: 'text' };
import { fixed, template } from './template';
import artifactArrange from './tools/artifact_arrange.jinja' with { type: 'text' };
import artifactCopy from './tools/artifact_copy.jinja' with { type: 'text' };
import artifactCreate from './tools/artifact_create.jinja' with { type: 'text' };
import artifactDelete from './tools/artifact_delete.jinja' with { type: 'text' };
import artifactHome from './tools/artifact_home.jinja' with { type: 'text' };
import artifactList from './tools/artifact_list.jinja' with { type: 'text' };
import artifactMove from './tools/artifact_move.jinja' with { type: 'text' };
import artifactRead from './tools/artifact_read.jinja' with { type: 'text' };
import artifactRename from './tools/artifact_rename.jinja' with { type: 'text' };
import artifactRestore from './tools/artifact_restore.jinja' with { type: 'text' };
import artifactShare from './tools/artifact_share.jinja' with { type: 'text' };
import artifactSourceAdd from './tools/artifact_source_add.jinja' with { type: 'text' };
import artifactSourceRemove from './tools/artifact_source_remove.jinja' with { type: 'text' };
import artifactStateRead from './tools/artifact_state_read.jinja' with { type: 'text' };
import artifactStateUpdate from './tools/artifact_state_update.jinja' with { type: 'text' };
import artifactUpdate from './tools/artifact_update.jinja' with { type: 'text' };
import artifactVersions from './tools/artifact_versions.jinja' with { type: 'text' };
import askUser from './tools/ask_user.jinja' with { type: 'text' };
import changelogSearch from './tools/changelog_search.jinja' with { type: 'text' };
import chatDelete from './tools/chat_delete.jinja' with { type: 'text' };
import chatFork from './tools/chat_fork.jinja' with { type: 'text' };
import chatMove from './tools/chat_move.jinja' with { type: 'text' };
import chatPin from './tools/chat_pin.jinja' with { type: 'text' };
import chatRead from './tools/chat_read.jinja' with { type: 'text' };
import chatRename from './tools/chat_rename.jinja' with { type: 'text' };
import chatSearch from './tools/chat_search.jinja' with { type: 'text' };
import chatShare from './tools/chat_share.jinja' with { type: 'text' };
import computerMove from './tools/computer_move.jinja' with { type: 'text' };
import connectorAdd from './tools/connector_add.jinja' with { type: 'text' };
import connectorList from './tools/connector_list.jinja' with { type: 'text' };
import connectorRemove from './tools/connector_remove.jinja' with { type: 'text' };
import connectorUpdate from './tools/connector_update.jinja' with { type: 'text' };
import delegate from './tools/delegate.jinja' with { type: 'text' };
import directions from './tools/directions.jinja' with { type: 'text' };
import docsRead from './tools/docs_read.jinja' with { type: 'text' };
import forget from './tools/forget.jinja' with { type: 'text' };
import imageGenerate from './tools/image_generate.jinja' with { type: 'text' };
import imageShow from './tools/image_show.jinja' with { type: 'text' };
import libraryRead from './tools/library_read.jinja' with { type: 'text' };
import librarySearch from './tools/library_search.jinja' with { type: 'text' };
import locationAsk from './tools/location_ask.jinja' with { type: 'text' };
import mapShow from './tools/map_show.jinja' with { type: 'text' };
import memoryRead from './tools/memory_read.jinja' with { type: 'text' };
import memoryUpdate from './tools/memory_update.jinja' with { type: 'text' };
import placeSearch from './tools/place_search.jinja' with { type: 'text' };
import planUpdate from './tools/plan_update.jinja' with { type: 'text' };
import preferencesUpdate from './tools/preferences_update.jinja' with { type: 'text' };
import projectCreate from './tools/project_create.jinja' with { type: 'text' };
import projectDelete from './tools/project_delete.jinja' with { type: 'text' };
import projectFileAdd from './tools/project_file_add.jinja' with { type: 'text' };
import projectFileDelete from './tools/project_file_delete.jinja' with { type: 'text' };
import projectFileList from './tools/project_file_list.jinja' with { type: 'text' };
import projectFileRead from './tools/project_file_read.jinja' with { type: 'text' };
import projectList from './tools/project_list.jinja' with { type: 'text' };
import projectUpdate from './tools/project_update.jinja' with { type: 'text' };
import remember from './tools/remember.jinja' with { type: 'text' };
import sandboxEdit from './tools/sandbox_edit.jinja' with { type: 'text' };
import sandboxExec from './tools/sandbox_exec.jinja' with { type: 'text' };
import sandboxList from './tools/sandbox_list.jinja' with { type: 'text' };
import sandboxRead from './tools/sandbox_read.jinja' with { type: 'text' };
import sandboxSave from './tools/sandbox_save.jinja' with { type: 'text' };
import sandboxSearch from './tools/sandbox_search.jinja' with { type: 'text' };
import sandboxUpload from './tools/sandbox_upload.jinja' with { type: 'text' };
import sandboxWrite from './tools/sandbox_write.jinja' with { type: 'text' };
import scheduleCreate from './tools/schedule_create.jinja' with { type: 'text' };
import scheduleDelete from './tools/schedule_delete.jinja' with { type: 'text' };
import scheduleList from './tools/schedule_list.jinja' with { type: 'text' };
import scheduleRun from './tools/schedule_run.jinja' with { type: 'text' };
import scheduleRuns from './tools/schedule_runs.jinja' with { type: 'text' };
import scheduleUnchanged from './tools/schedule_unchanged.jinja' with { type: 'text' };
import scheduleUpdate from './tools/schedule_update.jinja' with { type: 'text' };
import skillCreate from './tools/skill_create.jinja' with { type: 'text' };
import skillDelete from './tools/skill_delete.jinja' with { type: 'text' };
import skillRead from './tools/skill_read.jinja' with { type: 'text' };
import skillUpdate from './tools/skill_update.jinja' with { type: 'text' };
import toolOutputRead from './tools/tool_output_read.jinja' with { type: 'text' };
import trashEmpty from './tools/trash_empty.jinja' with { type: 'text' };
import trashList from './tools/trash_list.jinja' with { type: 'text' };
import trashPurge from './tools/trash_purge.jinja' with { type: 'text' };
import trashRestore from './tools/trash_restore.jinja' with { type: 'text' };
import webFetch from './tools/web_fetch.jinja' with { type: 'text' };
import webSearch from './tools/web_search.jinja' with { type: 'text' };

function guarded(source: string) {
  return template<{ saving: string }>(source)({ saving: fixed(saving) });
}

export const descriptions = {
  artifact_arrange: fixed(artifactArrange),
  artifact_copy: fixed(artifactCopy),
  artifact_create: fixed(artifactCreate),
  artifact_delete: fixed(artifactDelete),
  artifact_home: fixed(artifactHome),
  artifact_list: fixed(artifactList),
  artifact_move: fixed(artifactMove),
  artifact_read: fixed(artifactRead),
  artifact_rename: fixed(artifactRename),
  artifact_restore: fixed(artifactRestore),
  artifact_share: fixed(artifactShare),
  artifact_source_add: fixed(artifactSourceAdd),
  artifact_source_remove: fixed(artifactSourceRemove),
  artifact_state_read: fixed(artifactStateRead),
  artifact_state_update: fixed(artifactStateUpdate),
  artifact_update: fixed(artifactUpdate),
  artifact_versions: fixed(artifactVersions),
  ask_user: fixed(askUser),
  changelog_search: template<{ limit: number }>(changelogSearch)({
    limit: CHANGELOG_SEARCH_LIMIT,
  }),
  chat_delete: fixed(chatDelete),
  chat_fork: fixed(chatFork),
  chat_move: fixed(chatMove),
  chat_pin: fixed(chatPin),
  chat_read: template<{ length: number }>(chatRead)({
    length: CHAT_READ_LENGTH,
  }),
  chat_rename: fixed(chatRename),
  chat_search: template<{ limit: number }>(chatSearch)({
    limit: CHAT_LIST_LIMIT,
  }),
  chat_share: fixed(chatShare),
  computer_move: fixed(computerMove),
  connector_add: fixed(connectorAdd),
  connector_list: fixed(connectorList),
  connector_remove: fixed(connectorRemove),
  connector_update: fixed(connectorUpdate),
  delegate: fixed(delegate),
  directions: fixed(directions),
  docs_read: fixed(docsRead),
  forget: fixed(forget),
  image_generate: fixed(imageGenerate),
  image_show: fixed(imageShow),
  library_read: template<{ length: number }>(libraryRead)({
    length: FILE_READ_LENGTH,
  }),
  library_search: fixed(librarySearch),
  location_ask: fixed(locationAsk),
  map_show: fixed(mapShow),
  memory_read: fixed(memoryRead),
  memory_update: guarded(memoryUpdate),
  place_search: fixed(placeSearch),
  plan_update: fixed(planUpdate),
  preferences_update: fixed(preferencesUpdate),
  project_create: fixed(projectCreate),
  project_delete: fixed(projectDelete),
  project_file_add: fixed(projectFileAdd),
  project_file_delete: fixed(projectFileDelete),
  project_file_list: fixed(projectFileList),
  project_file_read: template<{ length: number }>(projectFileRead)({
    length: FILE_READ_LENGTH,
  }),
  project_list: fixed(projectList),
  project_update: fixed(projectUpdate),
  remember: guarded(remember),
  sandbox_edit: fixed(sandboxEdit),
  sandbox_exec: fixed(sandboxExec),
  sandbox_list: fixed(sandboxList),
  sandbox_read: fixed(sandboxRead),
  sandbox_save: fixed(sandboxSave),
  sandbox_search: fixed(sandboxSearch),
  sandbox_upload: fixed(sandboxUpload),
  sandbox_write: fixed(sandboxWrite),
  schedule_create: fixed(scheduleCreate),
  schedule_delete: fixed(scheduleDelete),
  schedule_list: fixed(scheduleList),
  schedule_run: fixed(scheduleRun),
  schedule_runs: fixed(scheduleRuns),
  schedule_unchanged: fixed(scheduleUnchanged),
  schedule_update: fixed(scheduleUpdate),
  skill_create: fixed(skillCreate),
  skill_delete: fixed(skillDelete),
  skill_read: fixed(skillRead),
  skill_update: fixed(skillUpdate),
  tool_output_read: fixed(toolOutputRead),
  trash_empty: fixed(trashEmpty),
  trash_list: fixed(trashList),
  trash_purge: fixed(trashPurge),
  trash_restore: fixed(trashRestore),
  web_fetch: fixed(webFetch),
  web_search: fixed(webSearch),
} satisfies Record<Exclude<ToolName, 'codemode'>, string>;
