import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { ConversationId, Extension } from '@earendil-works/pi-durable';
import {
  artifactApps,
  artifacts,
  ask,
  assistant,
  codemode,
  compaction,
  connectorSettings,
  delegate,
  memory,
  output,
  plan,
  preferences,
  sandbox,
  skills,
  spend,
  title,
  userDocs,
} from '@lab/harness';

import { artifactStateAccess } from './artifact-state';
import { chats } from './chat-tools';
import { connectorAccess } from './connector-access';
import { harness } from './harness';
import { recordHelperUsage } from './helper-usage';
import { history } from './history-tools';
import { images } from './image-tools';
import { library } from './library-tools';
import { project } from './project-tools';
import { requireOwner } from './records';
import { createSandboxAccess } from './sandbox';
import { schedule } from './schedule-tools';
import { checkSpend } from './spend';
import { web } from './web-tools';

async function admit(conversationId: ConversationId) {
  await checkSpend(await requireOwner(conversationId));
}

const sandboxAccess = createSandboxAccess(
  async (ownerId) =>
    (await harness().snapshot(userDocs.computer, ownerId, BACKGROUND_CONTEXT))
      ?.network ?? 'full'
);

export const extensions: readonly Extension[] = [
  artifacts,
  artifactApps(artifactStateAccess),
  ask,
  assistant,
  chats,
  codemode,
  connectorSettings(connectorAccess),
  output,
  plan,
  preferences(requireOwner),
  compaction(recordHelperUsage),
  history,
  images,
  library,
  memory(requireOwner),
  project,
  sandbox(sandboxAccess, requireOwner),
  schedule,
  skills(requireOwner),
  title(recordHelperUsage),
  web,
  delegate(admit),
  spend(admit),
];
