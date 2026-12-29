import { defineExtension, section } from '@earendil-works/pi-durable';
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
  readTool,
  text,
  templates,
  descriptions,
} from '@lab/harness';
import { STORE_KEY_LENGTH, STORE_VALUE_LENGTH } from '@lab/protocol/lengths';

import { requireOwner } from '../core/records';
import { requirePayer } from '../transcript/payer';
import { changeValue, readValues } from './state';

type ArtifactValue = { key: string; value: string };

function listing(title: string, id: string, values: readonly ArtifactValue[]) {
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
  parameters: obj({ id: artifactId }),
  execute: async ({ id }, api, context) => {
    const doc = await api.snapshot(ArtifactsDoc, api.conversationId, context);

    const artifact = doc?.artifacts[id];

    if (!artifact) {
      return failure(`No artifact has the id "${id}".`);
    }

    const values = await readValues(api.conversationId, id);

    return {
      details: { id, keys: values.length, title: artifact.title },
      output: text(listing(artifact.title, id, values)),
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
  execute: async ({ edits, id, key, value }, api, context) => {
    if ((edits === undefined) === (value === undefined)) {
      return failure('Pass either edits or value.');
    }

    const doc = await api.snapshot(ArtifactsDoc, api.conversationId, context);

    const artifact = doc?.artifacts[id];

    if (!artifact) {
      return failure(`No artifact has the id "${id}".`);
    }

    const { title } = artifact;

    const [ownerId, userId] = await Promise.all([
      requireOwner(api.conversationId),
      requirePayer(api.conversationId),
    ]);

    const result = await changeValue(
      { ownerId, userId },
      api.conversationId,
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

export const artifactApps = defineExtension({
  name: 'lab.artifact-apps',
  sections: [section('artifact_apps', () => templates.artifactApps)],
  tools: [stateRead, stateUpdate],
});
