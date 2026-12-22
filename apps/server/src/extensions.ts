import type { ConversationId, Extension } from '@earendil-works/pi-durable';
import {
  artifacts,
  ask,
  assistant,
  codemode,
  compaction,
  delegate,
  memory,
  output,
  plan,
  preferences,
  skills,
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
import { project } from './project-tools';
import { requireOwner } from './records';
import { sandbox } from './sandbox-tools';
import { schedule } from './schedule-tools';
import { checkSpend } from './spend';
import { web } from './web-tools';

async function admit(conversationId: ConversationId) {
  await checkSpend(await requireOwner(conversationId));
}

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
  preferences(requireOwner),
  compaction(recordHelperUsage),
  history,
  images,
  library,
  memory(requireOwner),
  project,
  sandbox,
  schedule,
  skills(requireOwner),
  title(recordHelperUsage),
  web,
  delegate(admit),
  spend(admit),
];
