import { chatTools } from '../chats/agent-tools';
import { traceTools } from '../chats/trace-tools';

export const tools = [...traceTools, ...chatTools];
