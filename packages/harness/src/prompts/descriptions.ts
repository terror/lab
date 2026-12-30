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
import artifactStateRead from './tools/artifact_state_read.jinja' with { type: 'text' };
import artifactStateUpdate from './tools/artifact_state_update.jinja' with { type: 'text' };
import artifactUpdate from './tools/artifact_update.jinja' with { type: 'text' };
import artifactVersions from './tools/artifact_versions.jinja' with { type: 'text' };
import askUser from './tools/ask_user.jinja' with { type: 'text' };
import chatAnswer from './tools/chat_answer.jinja' with { type: 'text' };
import chatDelete from './tools/chat_delete.jinja' with { type: 'text' };
import chatFork from './tools/chat_fork.jinja' with { type: 'text' };
import chatList from './tools/chat_list.jinja' with { type: 'text' };
import chatMove from './tools/chat_move.jinja' with { type: 'text' };
import chatPin from './tools/chat_pin.jinja' with { type: 'text' };
import chatRead from './tools/chat_read.jinja' with { type: 'text' };
import chatRename from './tools/chat_rename.jinja' with { type: 'text' };
import chatRetry from './tools/chat_retry.jinja' with { type: 'text' };
import chatSearch from './tools/chat_search.jinja' with { type: 'text' };
import chatSend from './tools/chat_send.jinja' with { type: 'text' };
import chatShare from './tools/chat_share.jinja' with { type: 'text' };
import chatStart from './tools/chat_start.jinja' with { type: 'text' };
import chatStop from './tools/chat_stop.jinja' with { type: 'text' };
import chatWait from './tools/chat_wait.jinja' with { type: 'text' };
import computerMove from './tools/computer_move.jinja' with { type: 'text' };
import connectorAdd from './tools/connector_add.jinja' with { type: 'text' };
import connectorList from './tools/connector_list.jinja' with { type: 'text' };
import connectorRemove from './tools/connector_remove.jinja' with { type: 'text' };
import connectorUpdate from './tools/connector_update.jinja' with { type: 'text' };
import delegate from './tools/delegate.jinja' with { type: 'text' };
import directions from './tools/directions.jinja' with { type: 'text' };
import forget from './tools/forget.jinja' with { type: 'text' };
import imageGenerate from './tools/image_generate.jinja' with { type: 'text' };
import imageShow from './tools/image_show.jinja' with { type: 'text' };
import libraryRead from './tools/library_read.jinja' with { type: 'text' };
import librarySearch from './tools/library_search.jinja' with { type: 'text' };
import locationAsk from './tools/location_ask.jinja' with { type: 'text' };
import mapShow from './tools/map_show.jinja' with { type: 'text' };
import memoryRead from './tools/memory_read.jinja' with { type: 'text' };
import memoryUpdate from './tools/memory_update.jinja' with { type: 'text' };
import modelList from './tools/model_list.jinja' with { type: 'text' };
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
import traceFailures from './tools/trace_failures.jinja' with { type: 'text' };
import traceRead from './tools/trace_read.jinja' with { type: 'text' };
import traceStep from './tools/trace_step.jinja' with { type: 'text' };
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
  artifactArrange: fixed(artifactArrange),
  artifactCopy: fixed(artifactCopy),
  artifactCreate: fixed(artifactCreate),
  artifactDelete: fixed(artifactDelete),
  artifactHome: fixed(artifactHome),
  artifactList: fixed(artifactList),
  artifactMove: fixed(artifactMove),
  artifactRead: fixed(artifactRead),
  artifactRename: fixed(artifactRename),
  artifactRestore: fixed(artifactRestore),
  artifactShare: fixed(artifactShare),
  artifactStateRead: fixed(artifactStateRead),
  artifactStateUpdate: fixed(artifactStateUpdate),
  artifactUpdate: fixed(artifactUpdate),
  artifactVersions: fixed(artifactVersions),
  askUser: fixed(askUser),
  chatAnswer: fixed(chatAnswer),
  chatDelete: fixed(chatDelete),
  chatList: template<{ limit: number }>(chatList),
  chatFork: fixed(chatFork),
  chatMove: fixed(chatMove),
  chatPin: fixed(chatPin),
  chatRead: template<{ length: number }>(chatRead),
  chatRename: fixed(chatRename),
  chatRetry: fixed(chatRetry),
  chatShare: fixed(chatShare),
  chatSearch: template<{ limit: number }>(chatSearch),
  chatSend: fixed(chatSend),
  chatStart: fixed(chatStart),
  chatStop: fixed(chatStop),
  chatWait: template<{ seconds: number }>(chatWait),
  computerMove: fixed(computerMove),
  connectorAdd: fixed(connectorAdd),
  connectorList: fixed(connectorList),
  connectorRemove: fixed(connectorRemove),
  connectorUpdate: fixed(connectorUpdate),
  delegate: fixed(delegate),
  directions: fixed(directions),
  forget: fixed(forget),
  imageGenerate: fixed(imageGenerate),
  imageShow: fixed(imageShow),
  libraryRead: template<{ length: number }>(libraryRead),
  librarySearch: fixed(librarySearch),
  locationAsk: fixed(locationAsk),
  mapShow: fixed(mapShow),
  memoryRead: fixed(memoryRead),
  memoryUpdate: guarded(memoryUpdate),
  modelList: fixed(modelList),
  placeSearch: fixed(placeSearch),
  planUpdate: fixed(planUpdate),
  preferencesUpdate: fixed(preferencesUpdate),
  projectCreate: fixed(projectCreate),
  projectDelete: fixed(projectDelete),
  projectFileAdd: fixed(projectFileAdd),
  projectFileDelete: fixed(projectFileDelete),
  projectFileList: fixed(projectFileList),
  projectFileRead: template<{ length: number }>(projectFileRead),
  projectList: fixed(projectList),
  projectUpdate: fixed(projectUpdate),
  remember: guarded(remember),
  sandboxEdit: fixed(sandboxEdit),
  sandboxExec: fixed(sandboxExec),
  sandboxList: fixed(sandboxList),
  sandboxRead: fixed(sandboxRead),
  sandboxSave: fixed(sandboxSave),
  sandboxSearch: fixed(sandboxSearch),
  sandboxUpload: fixed(sandboxUpload),
  sandboxWrite: fixed(sandboxWrite),
  scheduleCreate: fixed(scheduleCreate),
  scheduleDelete: fixed(scheduleDelete),
  scheduleList: fixed(scheduleList),
  scheduleRun: fixed(scheduleRun),
  scheduleRuns: fixed(scheduleRuns),
  scheduleUnchanged: fixed(scheduleUnchanged),
  scheduleUpdate: fixed(scheduleUpdate),
  skillCreate: fixed(skillCreate),
  skillDelete: fixed(skillDelete),
  skillRead: fixed(skillRead),
  skillUpdate: fixed(skillUpdate),
  toolOutputRead: fixed(toolOutputRead),
  traceFailures: template<{ chats: number }>(traceFailures),
  traceRead: template<{ steps: number }>(traceRead),
  traceStep: template<{ length: number }>(traceStep),
  trashEmpty: fixed(trashEmpty),
  trashList: fixed(trashList),
  trashPurge: fixed(trashPurge),
  trashRestore: fixed(trashRestore),
  webFetch: fixed(webFetch),
  webSearch: fixed(webSearch),
};
