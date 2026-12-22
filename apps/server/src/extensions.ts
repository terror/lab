import type { ConversationId, Extension } from '@earendil-works/pi-durable';
import {
  type Grant,
  artifacts,
  ask,
  assistant,
  codemode,
  compaction,
  delegate,
  output,
  plan,
  spend,
  title,
} from '@lab/harness';

import { artifactApps } from './artifact-tools';
import { chats } from './chat-tools';
import { connectorSettings } from './connector-tools';
import { recordHelperUsage } from './helper-usage';
import { history } from './history-tools';
import { images } from './image-tools';
import { library } from './library-tools';
import { memory } from './memory-tools';
import { preferences } from './preference-tools';
import { project } from './project-tools';
import { requireOwner } from './records';
import { sandbox } from './sandbox-tools';
import { schedule } from './schedule-tools';
import { skills } from './skill-tools';
import { checkSpend } from './spend';
import { web } from './web-tools';

async function admit(conversationId: ConversationId) {
  await checkSpend(await requireOwner(conversationId));
}

const compact = compaction(recordHelperUsage);

const limitSpend = spend(admit);

export const grants: readonly Grant[] = [
  { extension: assistant, tools: [] },
  { extension: compact, tools: [] },
  { extension: history, tools: ['chat_read', 'chat_search'] },
  { extension: library, tools: ['library_read', 'library_search'] },
  { extension: output, tools: ['tool_output_read'] },
  { extension: sandbox, tools: ['sandbox_list', 'sandbox_read'] },
  { extension: limitSpend, tools: [] },
  { extension: web, tools: ['web_fetch', 'web_search'] },
];

export const extensions: readonly Extension[] = [
  artifacts,
  artifactApps,
  ask,
  assistant,
  chats,
  codemode,
  connectorSettings,
  output,
  plan,
  preferences,
  compact,
  history,
  images,
  library,
  memory,
  project,
  sandbox,
  schedule,
  skills,
  title(recordHelperUsage),
  web,
  delegate(admit, grants),
  limitSpend,
];
