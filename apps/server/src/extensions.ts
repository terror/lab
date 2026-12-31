import type { ConversationId, Extension } from '@earendil-works/pi-durable';
import {
  type Grant,
  answer,
  appTools,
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
import { HTTPException } from 'hono/http-exception';

import { apps, artifactApps } from './artifacts/tools';
import { tryApp } from './artifacts/trial';
import { cards } from './chats/cards';
import { sharedExtensions } from './chats/sharing';
import { chats } from './chats/tools';
import { connectorSettings } from './connectors/tools';
import { isShared } from './core/records';
import { report } from './core/report';
import { userTimezone } from './core/timezone';
import { docs } from './docs/tools';
import { history } from './history/tools';
import { images } from './images/tools';
import { library } from './library/tools';
import { memory } from './memory/tools';
import { modelsFor } from './models/models';
import { location, places } from './places/tools';
import { preferences } from './preferences/tools';
import { project } from './projects/tools';
import { sandbox } from './sandbox/tools';
import { schedule } from './schedules/tools';
import { skills } from './skills/tools';
import { requirePayer } from './transcript/payer';
import { trash } from './trash/tools';
import { recordHelperUsage } from './usage/helpers';
import { checkSpend } from './usage/spend';
import { web } from './web/tools';

async function admit(conversationId: ConversationId) {
  await checkSpend(await requirePayer(conversationId));
}

export async function blocked(conversationId: ConversationId) {
  try {
    await admit(conversationId);

    return false;
  } catch (error) {
    if (error instanceof HTTPException) {
      return true;
    }

    report(error);

    return false;
  }
}

const compact = compaction(modelsFor, recordHelperUsage);

const identity = assistant(userTimezone);

const limitSpend = spend(blocked);

export const grants: readonly Grant[] = [
  { extension: identity, tools: [] },
  { extension: answer, tools: [] },
  { extension: compact, tools: [] },
  { extension: docs, tools: ['changelog_search', 'docs_read'] },
  { extension: history, tools: ['chat_read', 'chat_search'] },
  { extension: library, tools: ['library_read', 'library_search'] },
  { extension: output, tools: ['tool_output_read'] },
  {
    extension: sandbox,
    tools: ['sandbox_list', 'sandbox_read', 'sandbox_search'],
  },
  { extension: limitSpend, tools: [] },
  { extension: web, tools: ['web_fetch', 'web_search'] },
];

const shareable = new Set<string>(sharedExtensions);

async function granted(conversationId: ConversationId) {
  return (await isShared(conversationId))
    ? grants.filter(({ extension }) => shareable.has(extension.name))
    : grants;
}

export const extensions: readonly Extension[] = [
  answer,
  apps,
  appTools(tryApp),
  artifactApps,
  ask,
  identity,
  cards,
  chats,
  trash,
  codemode,
  connectorSettings,
  docs,
  output,
  location,
  places,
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
  title(modelsFor, recordHelperUsage),
  web,
  delegate(admit, granted),
  limitSpend,
];
