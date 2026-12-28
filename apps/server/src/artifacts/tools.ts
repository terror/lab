import { defineExtension, section } from '@earendil-works/pi-durable';
import {
  obj,
  ArtifactsDoc,
  artifactId,
  failure,
  readTool,
  text,
  templates,
} from '@lab/harness';

import { readValues } from './state';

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
  description:
    'Read the values an artifact in this chat saved with lab.store, for example to see what the user tracked in it.',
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

export const artifactApps = defineExtension({
  name: 'lab.artifact-apps',
  sections: [section('artifact_apps', () => templates.artifactApps)],
  tools: [stateRead],
});
