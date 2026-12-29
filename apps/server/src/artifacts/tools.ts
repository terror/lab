import type { Context } from '@earendil-works/chord/context';
import {
  type ToolExecutionApi,
  defineExtension,
  section,
} from '@earendil-works/pi-durable';
import {
  applyEdits,
  artifactEdits,
  labTool,
  obj,
  opt,
  str,
  ArtifactsDoc,
  artifactId,
  failure,
  int,
  listing,
  readTool,
  text,
  templates,
  descriptions,
} from '@lab/harness';
import {
  SEARCH_LENGTH,
  STORE_KEY_LENGTH,
  STORE_VALUE_LENGTH,
} from '@lab/protocol/lengths';

import { harness } from '../core/harness';
import { toConversationId } from '../core/ids';
import { requirePayer } from '../transcript/payer';
import { appChat, reachableApps } from './reach';
import { changeValue, readValues } from './state';

const LIST_LIMIT = 50;

const chatParameter = opt(
  int({
    description:
      'The chat the artifact is in, from artifact_list. Defaults to this chat.',
    minimum: 1,
  })
);

async function findArtifact(
  api: ToolExecutionApi,
  context: Context,
  { chat, id }: { chat?: number; id: string }
) {
  const place = await appChat(
    api.conversationId,
    id,
    chat === undefined ? undefined : toConversationId(chat)
  );

  const doc =
    place && (await harness().snapshot(ArtifactsDoc, place.id, context));

  const artifact = doc?.artifacts[id];

  return place && artifact && { ...place, title: artifact.title };
}

type ArtifactValue = { key: string; value: string };

function savedText(
  title: string,
  id: string,
  values: readonly ArtifactValue[]
) {
  if (values.length === 0) {
    return `"${title}" (${id}) has nothing saved.`;
  }

  return [
    `"${title}" (${id}) saved:`,
    '',
    ...values.map(({ key, value }) => `${key}: ${value}`),
  ].join('\n');
}

const stateRead = readTool({
  name: 'artifact_state_read',
  description: descriptions.artifactStateRead,
  parameters: obj({ chat: chatParameter, id: artifactId }),
  execute: async ({ chat, id }, api, context) => {
    const artifact = await findArtifact(api, context, { chat, id });

    if (!artifact) {
      return failure(`No artifact has the id "${id}".`);
    }

    const { title } = artifact;

    const values = await readValues(artifact.id, id);

    return {
      details: { id, keys: values.length, title },
      output: text(savedText(title, id, values)),
    };
  },
});

function checked(value: string) {
  if (value.length > STORE_VALUE_LENGTH) {
    return {
      error: `The new value is longer than ${STORE_VALUE_LENGTH} characters.`,
    };
  }

  try {
    JSON.parse(value);

    return { value };
  } catch {
    return { error: 'The new value is not valid JSON.' };
  }
}

const stateUpdate = labTool({
  name: 'artifact_state_update',
  description: descriptions.artifactStateUpdate,
  callers: ['model', 'tools'],
  parameters: obj({
    chat: chatParameter,
    edits: opt(artifactEdits),
    id: artifactId,
    key: str({
      description: 'The key the value is saved under.',
      maxLength: STORE_KEY_LENGTH,
      minLength: 1,
    }),
    value: opt(
      str({
        description: 'The complete new value, as JSON.',
        maxLength: STORE_VALUE_LENGTH,
        minLength: 1,
      })
    ),
  }),
  execute: async ({ chat, edits, id, key, value }, api, context) => {
    if ((edits === undefined) === (value === undefined)) {
      return failure(
        edits
          ? 'Pass either edits or value, not both. To replace the whole value, call this again with value and leave edits out.'
          : 'Pass either edits or value.'
      );
    }

    const artifact = await findArtifact(api, context, { chat, id });

    if (!artifact) {
      return failure(`No artifact has the id "${id}".`);
    }

    const { ownerId, title } = artifact;

    const result = await changeValue(
      { ownerId, userId: await requirePayer(api.conversationId) },
      artifact.id,
      id,
      key,
      (current) => {
        if (value !== undefined) {
          return checked(value);
        }

        if (current === null) {
          return { error: `"${title}" has nothing saved under "${key}".` };
        }

        const next = applyEdits(current, edits ?? []);

        return 'error' in next ? next : checked(next.content);
      }
    );

    if ('error' in result) {
      return failure(result.error);
    }

    return {
      details: { id, key, title },
      output: text(`Changed "${key}" in "${title}" (${id}).`),
    };
  },
});

const list = readTool({
  name: 'artifact_list',
  description: descriptions.artifactList,
  parameters: obj({
    query: opt(
      str({
        description: 'Words to match in titles.',
        maxLength: SEARCH_LENGTH,
      })
    ),
  }),
  execute: async ({ query }, api) => {
    const found = await reachableApps(api.conversationId, query);

    const apps = found.slice(0, LIST_LIMIT);

    return {
      details: {
        apps: apps.map(({ chat, id, title }) => ({ chat, id, title })),
        count: apps.length,
      },
      output: listing(apps, {
        empty: 'No matching artifacts.',
        line: ({ chat, from, id, title, updatedAt }) =>
          `"${title}" (id ${id}, chat ${chat}, ${updatedAt.slice(0, 10)}${from ? `, shared by ${from}` : ''})`,
        note:
          found.length > LIST_LIMIT
            ? `Only the newest ${LIST_LIMIT} are listed. Use a query to find older ones.`
            : undefined,
      }),
    };
  },
});

export const apps = defineExtension({
  name: 'lab.apps',
  sections: [section('apps', () => templates.apps)],
  tools: [list],
});

export const artifactApps = defineExtension({
  name: 'lab.artifact-apps',
  sections: [section('artifact_apps', () => templates.artifactApps)],
  tools: [stateRead, stateUpdate],
});
