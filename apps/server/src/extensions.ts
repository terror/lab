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
  images,
  library,
  memory,
  output,
  plan,
  preferences,
  sandbox,
  schedule,
  skills,
  spend,
  title,
  userDocs,
  web,
} from '@lab/harness';

import { artifactStateAccess } from './artifact-state';
import { chats } from './chat-tools';
import { connectorAccess } from './connector-access';
import { harness } from './harness';
import { recordHelperUsage } from './helper-usage';
import { history } from './history-tools';
import { imageAccess } from './image-access';
import { libraryAccess } from './library-access';
import { project } from './project-tools';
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
  chats,
  codemode,
  connectorSettings(connectorAccess),
  output,
  plan,
  preferences(requireOwner),
  compaction(recordHelperUsage),
  history,
  images(imageAccess),
  library(libraryAccess),
  memory(requireOwner),
  project,
  sandbox(sandboxAccess, requireOwner),
  schedule(scheduleAccess, requireOwner),
  skills(requireOwner),
  title(recordHelperUsage),
  web(webAccess()),
  delegate(admit),
  spend(admit),
];
