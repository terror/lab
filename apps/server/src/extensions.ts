import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { ConversationId, Extension } from '@earendil-works/pi-durable';
import {
  artifactApps,
  artifacts,
  ask,
  assistant,
  chats,
  codemode,
  compaction,
  connectorSettings,
  delegate,
  history,
  images,
  library,
  memory,
  output,
  plan,
  preferences,
  project,
  sandbox,
  schedule,
  skills,
  spend,
  title,
  userDocs,
  web,
} from '@lab/harness';

import { artifactStateAccess } from './artifact-state';
import { chatsAccess } from './chat-access';
import { connectorAccess } from './connector-access';
import { harness } from './harness';
import { recordHelperUsage } from './helper-usage';
import { historyAccess } from './history-access';
import { imageAccess } from './image-access';
import { libraryAccess } from './library-access';
import { projectAccess } from './project-tools';
import { requireOwner } from './records';
import { createSandboxAccess } from './sandbox';
import { scheduleAccess } from './schedule-access';
import { checkSpend } from './spend';
import { webAccess } from './web-access';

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
  chats(chatsAccess),
  codemode,
  connectorSettings(connectorAccess),
  output,
  plan,
  preferences(requireOwner),
  compaction(recordHelperUsage),
  history(historyAccess, requireOwner),
  images(imageAccess),
  library(libraryAccess),
  memory(requireOwner),
  project(projectAccess),
  sandbox(sandboxAccess, requireOwner),
  schedule(scheduleAccess, requireOwner),
  skills(requireOwner),
  title(recordHelperUsage),
  web(webAccess()),
  delegate(admit),
  spend(admit),
];
