import scheduleCreate from './agents/schedule_create.jinja' with { type: 'text' };
import scheduleUpdate from './agents/schedule_update.jinja' with { type: 'text' };
import { fixed, template } from './template';
import chatAnswer from './tools/chat_answer.jinja' with { type: 'text' };
import chatList from './tools/chat_list.jinja' with { type: 'text' };
import chatRetry from './tools/chat_retry.jinja' with { type: 'text' };
import chatSend from './tools/chat_send.jinja' with { type: 'text' };
import chatStart from './tools/chat_start.jinja' with { type: 'text' };
import chatStop from './tools/chat_stop.jinja' with { type: 'text' };
import chatWait from './tools/chat_wait.jinja' with { type: 'text' };
import commandList from './tools/command_list.jinja' with { type: 'text' };
import commandRun from './tools/command_run.jinja' with { type: 'text' };
import memoryList from './tools/memory_list.jinja' with { type: 'text' };
import modelList from './tools/model_list.jinja' with { type: 'text' };
import projectRead from './tools/project_read.jinja' with { type: 'text' };
import skillList from './tools/skill_list.jinja' with { type: 'text' };
import traceFailures from './tools/trace_failures.jinja' with { type: 'text' };
import traceRead from './tools/trace_read.jinja' with { type: 'text' };
import traceStep from './tools/trace_step.jinja' with { type: 'text' };

export const mcpDescriptions = {
  chatAnswer: fixed(chatAnswer),
  chatList: template<{ limit: number }>(chatList),
  chatRetry: fixed(chatRetry),
  chatSend: fixed(chatSend),
  chatStart: fixed(chatStart),
  chatStop: fixed(chatStop),
  chatWait: template<{ seconds: number }>(chatWait),
  commandList: fixed(commandList),
  commandRun: fixed(commandRun),
  memoryList: fixed(memoryList),
  modelList: fixed(modelList),
  projectRead: fixed(projectRead),
  scheduleCreate: fixed(scheduleCreate),
  scheduleUpdate: fixed(scheduleUpdate),
  skillList: fixed(skillList),
  traceFailures: template<{ chats: number }>(traceFailures),
  traceRead: template<{ steps: number }>(traceRead),
  traceStep: template<{ length: number }>(traceStep),
};
