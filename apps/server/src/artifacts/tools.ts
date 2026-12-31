import { defineExtension, section } from '@earendil-works/pi-durable';
import {
  applyEdits,
  arr,
  artifactEdits,
  bool,
  labTool,
  obj,
  oneOf,
  opt,
  str,
  artifactId,
  failure,
  listing,
  readTool,
  text,
  templates,
} from '@lab/harness';
import { homeSizeNames } from '@lab/protocol/home';
import {
  SEARCH_LENGTH,
  STORE_KEY_LENGTH,
  STORE_VALUE_LENGTH,
} from '@lab/protocol/lengths';

import { listSources } from '../app-data/sources';
import { changeValue, readValues } from '../app-data/state';
import { appKey } from '../core/records';
import { requirePayer } from '../transcript/payer';
import { chatParameter, findArtifact, withArtifact } from './find-app';
import {
  addToHome,
  onHome,
  orderHome,
  removeFromHome,
  sizeOnHome,
} from './home';
import {
  copy,
  move,
  remove,
  rename,
  restore,
  share,
  versions,
} from './manage-tools';
import { reachableApps } from './reach';
import { sourceAdd, sourceRemove } from './source-tools';

const LIST_LIMIT = 50;

type ArtifactValue = { key: string; value: string };

type LiveSource = { minutes: number; name: string; url: string };

function sourceText(sources: readonly LiveSource[]) {
  if (sources.length === 0) {
    return '';
  }

  const lines = sources.map(
    ({ minutes, name, url }) => `${name}: ${url} (every ${minutes} min)`
  );

  return ['', '', 'It reads live data with lab.source:', ...lines].join('\n');
}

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
  parameters: obj({ chat: chatParameter, id: artifactId }),
  execute: ({ chat, id }, api, context) =>
    withArtifact(api, context, { chat, id }, async (artifact) => {
      const { title } = artifact;

      const values = await readValues(artifact.id, id);

      const sources = await listSources({
        artifactId: id,
        conversationId: artifact.id,
      });

      return {
        details: { id, keys: values.length, title },
        output: text(savedText(title, id, values) + sourceText(sources)),
      };
    }),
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

    return withArtifact(api, context, { chat, id }, async (artifact) => {
      const { ownerId, title } = artifact;
      const { userId } = await requirePayer(api.conversationId);

      const result = await changeValue(
        { ownerId, userId },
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
    });
  },
});

const list = readTool({
  name: 'artifact_list',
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

    const { userId } = await requirePayer(api.conversationId);

    const kept = await onHome(userId);

    return {
      details: {
        apps: apps.map(({ chat, id, title }) => ({ chat, id, title })),
        count: apps.length,
      },
      output: listing(apps, {
        empty: 'No matching artifacts.',
        line: ({ chat, from, id, title, updatedAt }) => {
          const facts = [
            `id ${id}`,
            `chat ${chat}`,
            updatedAt.slice(0, 10),
            ...(from ? [`shared by ${from}`] : []),
            ...(kept.has(appKey({ artifactId: id, conversationId: chat }))
              ? ['on the home page']
              : []),
          ];

          return `"${title}" (${facts.join(', ')})`;
        },
        note:
          found.length > LIST_LIMIT
            ? `Only the newest ${LIST_LIMIT} are listed. Use a query to find older ones.`
            : undefined,
      }),
    };
  },
});

const size = oneOf(homeSizeNames, {
  description:
    'How much room it gets: small is a third of the width, medium half, wide all of it, tall half and twice as high, large all of it and twice as high. Leave it out to keep its size.',
});

const HOME_LIMIT = 50;

const arrange = labTool({
  name: 'artifact_arrange',
  callers: ['model', 'tools'],
  executionMode: 'sequential',
  parameters: obj({
    apps: arr(obj({ chat: chatParameter, id: artifactId, size: opt(size) }), {
      maxItems: HOME_LIMIT,
      minItems: 1,
    }),
  }),
  execute: async ({ apps: chosen }, api, context) => {
    const found = await Promise.all(
      chosen.map(async ({ chat, id }) =>
        findArtifact(api, context, { chat, id })
      )
    );

    const places = chosen.flatMap(({ id, size: room }, index) => {
      const app = found[index];

      return app
        ? [
            {
              artifactId: id,
              conversationId: app.id,
              size: room,
              title: app.title,
            },
          ]
        : [];
    });

    const missing = chosen.filter((_, index) => !found[index]);

    if (missing.length > 0) {
      return failure(
        `No artifact has the id ${missing.map(({ id }) => `"${id}"`).join(' or ')}.`
      );
    }

    const { userId } = await requirePayer(api.conversationId);

    await orderHome(userId, places);

    return {
      details: {
        apps: places.map(({ artifactId: id, title }) => ({ id, title })),
      },
      output: text(
        `The home page starts with ${places.map(({ title }) => `"${title}"`).join(', ')}.`
      ),
    };
  },
});

const home = labTool({
  name: 'artifact_home',
  callers: ['model', 'tools'],
  parameters: obj({
    chat: chatParameter,
    id: artifactId,
    shown: bool({
      description: 'True to put it on the home page, false to take it off.',
    }),
    size: opt(size),
  }),
  execute: ({ chat, id, shown, size: chosen }, api, context) =>
    withArtifact(api, context, { chat, id }, async (artifact) => {
      const { title } = artifact;
      const { userId } = await requirePayer(api.conversationId);

      if (shown) {
        await addToHome(userId, artifact.id, id);

        if (chosen) {
          await sizeOnHome(
            userId,
            { artifactId: id, conversationId: artifact.id },
            chosen
          );
        }
      } else {
        await removeFromHome(userId, artifact.id, id);
      }

      return {
        details: { id, shown, title },
        output: text(
          shown
            ? `"${title}" (${id}) is on the user's home page.`
            : `"${title}" (${id}) is off the user's home page.`
        ),
      };
    }),
});

export const apps = defineExtension({
  name: 'lab.apps',
  sections: [section('apps', () => templates.apps)],
  tools: [
    arrange,
    copy,
    home,
    list,
    move,
    remove,
    rename,
    restore,
    share,
    sourceAdd,
    sourceRemove,
    versions,
  ],
});

export const artifactApps = defineExtension({
  name: 'lab.artifact-apps',
  sections: [section('artifact_apps', () => templates.artifactApps)],
  tools: [stateRead, stateUpdate],
});
