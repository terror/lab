import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { ConversationId } from '@earendil-works/pi-durable';
import {
  artifactId,
  changeArtifact,
  descriptions,
  failure,
  int,
  labTool,
  listing,
  obj,
  readTool,
  str,
  text,
} from '@lab/harness';
import { ARTIFACT_TITLE_LENGTH } from '@lab/protocol/details';

import { harness } from '../core/harness';
import { canOpen, isShared } from '../core/records';
import { requirePayer } from '../transcript/payer';
import { copyArtifact } from './copy';
import { chatParameter, findArtifact } from './find-app';
import { restoreVersion, versionsOf } from './versions';

const missing = (id: string) => failure(`No artifact has the id "${id}".`);

const foreign = (title: string) =>
  failure(`"${title}" is someone else's, so only they can change it.`);

async function requireConversation(id: ConversationId) {
  const conversation = await harness().conversation(id, BACKGROUND_CONTEXT);

  if (!conversation) {
    throw new Error('This chat is gone.');
  }

  return conversation;
}

export const rename = labTool({
  name: 'artifact_rename',
  trims: ['title'],
  description: descriptions.artifactRename,
  callers: ['model', 'tools'],
  executionMode: 'sequential',
  parameters: obj({
    chat: chatParameter,
    id: artifactId,
    title: str({
      description: 'The new title.',
      maxLength: ARTIFACT_TITLE_LENGTH,
      minLength: 1,
    }),
  }),
  execute: async ({ chat, id, title }, api, context) => {
    const found = await findArtifact(api, context, { chat, id });

    if (!found) {
      return missing(id);
    }

    if (found.ownerId !== (await requirePayer(api.conversationId))) {
      return foreign(found.title);
    }

    const conversation = await requireConversation(found.id);

    await conversation.commit(
      (tx) =>
        changeArtifact(tx, conversation.id, id, (current) => ({
          ...current,
          title,
        })),
      BACKGROUND_CONTEXT
    );

    return {
      details: { id, title },
      output: text(`Renamed "${found.title}" (${id}) to "${title}".`),
    };
  },
});

export const copy = labTool({
  name: 'artifact_copy',
  description: descriptions.artifactCopy,
  callers: ['model', 'tools'],
  parameters: obj({ chat: chatParameter, id: artifactId }),
  execute: async ({ chat, id }, api, context) => {
    const found = await findArtifact(api, context, { chat, id });

    if (!found) {
      return missing(id);
    }

    const { artifact, ownerId, title } = found;

    const copied = await copyArtifact(
      await requirePayer(api.conversationId),
      { id: found.id, ownerId, shared: await isShared(found.id) },
      id,
      artifact
    );

    return {
      details: { chat: copied, id, title },
      output: text(
        `Copied "${title}" (${id}) to its own new chat, ${copied}. The copy has nothing saved yet.`
      ),
    };
  },
});

export const versions = readTool({
  name: 'artifact_versions',
  description: descriptions.artifactVersions,
  parameters: obj({ chat: chatParameter, id: artifactId }),
  execute: async ({ chat, id }, api, context) => {
    const found = await findArtifact(api, context, { chat, id });

    if (!found) {
      return missing(id);
    }

    const { title } = found;

    if (!(await canOpen(await requirePayer(api.conversationId), found.id))) {
      return failure(`The versions of "${title}" can't be opened.`);
    }

    const items = (
      await versionsOf(await requireConversation(found.id), id)
    ).toReversed();

    return {
      details: { count: items.length, id, title },
      output: listing(items, {
        empty: `"${title}" has no versions.`,
        line: (item) =>
          `version ${item.version}: "${item.title}", ${item.content.length} characters, ${new Date(item.at).toISOString().slice(0, 16)}Z`,
      }),
    };
  },
});

export const restore = labTool({
  name: 'artifact_restore',
  description: descriptions.artifactRestore,
  callers: ['model', 'tools'],
  executionMode: 'sequential',
  parameters: obj({
    chat: chatParameter,
    id: artifactId,
    version: int({
      description: 'The version to bring back, from artifact_versions.',
      minimum: 1,
    }),
  }),
  execute: async ({ chat, id, version }, api, context) => {
    const found = await findArtifact(api, context, { chat, id });

    if (!found) {
      return missing(id);
    }

    const userId = await requirePayer(api.conversationId);

    if (found.ownerId !== userId) {
      return foreign(found.title);
    }

    const restored =
      (await canOpen(userId, found.id)) &&
      (await restoreVersion(await requireConversation(found.id), id, version));

    if (!restored) {
      return failure(`"${found.title}" has no version ${version}.`);
    }

    return {
      details: { id, title: restored.title, version: restored.version },
      output: text(
        `Brought back version ${version} of "${restored.title}" (${id}) as version ${restored.version}.`
      ),
    };
  },
});
