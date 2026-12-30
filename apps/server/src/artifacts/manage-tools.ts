import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import {
  artifactId,
  bool,
  changeArtifact,
  descriptions,
  failure,
  int,
  labTool,
  listing,
  obj,
  once,
  opt,
  readTool,
  requestApproval,
  str,
  text,
  waitingTool,
  whenApproved,
} from '@lab/harness';
import { ARTIFACT_TITLE_LENGTH } from '@lab/protocol/details';

import {
  changedPeople,
  nameList,
  namedPeople,
  peopleParameter,
} from '../chats/named-people';
import { toConversationId } from '../core/ids';
import { canOpen, isShared, requireConversation } from '../core/records';
import { findProject } from '../projects/service';
import { requirePayer } from '../transcript/payer';
import { deleteApp } from './apps';
import { copyArtifact } from './copy';
import { chatParameter, findArtifact } from './find-app';
import { appPeople, setAppPeople } from './people';
import { pinArtifact, unpinArtifact } from './pins';
import { restoreVersion, versionsOf } from './versions';

const missing = (id: string) => failure(`No artifact has the id "${id}".`);

const foreign = (title: string) =>
  failure(`"${title}" is someone else's, so only they can change it.`);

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

export const move = labTool({
  name: 'artifact_move',
  description: descriptions.artifactMove,
  callers: ['model', 'tools'],
  parameters: obj({
    chat: chatParameter,
    id: artifactId,
    project_id: opt(
      int({ description: 'The project id from project_list.', minimum: 1 })
    ),
  }),
  execute: async ({ chat, id, project_id }, api, context) => {
    const found = await findArtifact(api, context, { chat, id });

    if (!found) {
      return missing(id);
    }

    const { artifact, ownerId, title } = found;

    if (ownerId !== (await requirePayer(api.conversationId))) {
      return foreign(title);
    }

    if (project_id === undefined) {
      await unpinArtifact(found.id, id);

      return {
        details: { id, project: null, title },
        output: text(`"${title}" (${id}) is not in a project.`),
      };
    }

    const project = await findProject(ownerId, project_id);

    if (
      !project ||
      !(await pinArtifact(ownerId, found.id, id, project.id, artifact.version))
    ) {
      return failure('No project has that id.');
    }

    return {
      details: { id, project: project.name, title },
      output: text(`"${title}" (${id}) is in the project "${project.name}".`),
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

export const remove = waitingTool({
  name: 'artifact_delete',
  description: descriptions.artifactDelete,
  parameters: obj({ chat: chatParameter, id: artifactId }),
  execute: async ({ chat, id }, api, context) => {
    const target = await once(api, 'target', context, async () => {
      const found = await findArtifact(api, context, { chat, id });

      return found
        ? {
            chat: found.id,
            owned: found.ownerId === (await requirePayer(api.conversationId)),
            title: found.title,
          }
        : null;
    });

    if (!target) {
      return missing(id);
    }

    const { owned, title } = target;

    if (!owned) {
      return foreign(title);
    }

    return whenApproved(
      requestApproval(api, context, {
        action: `Delete “${title}” forever`,
        summary: [
          'Everything saved in it will be permanently deleted too, for everyone who uses it.',
        ],
      }),
      'The user declined to delete it.',
      async () => {
        await deleteApp(
          await requireConversation(toConversationId(target.chat)),
          id
        );

        return {
          details: { app: { id, title } },
          output: text(`Permanently deleted "${title}" (${id}).`),
        };
      }
    );
  },
});

export const share = waitingTool({
  name: 'artifact_share',
  description: descriptions.artifactShare,
  parameters: obj({
    chat: chatParameter,
    id: artifactId,
    people: peopleParameter,
    shared: bool({
      description: 'True to share it with them, false to stop sharing it.',
    }),
  }),
  execute: async ({ chat, id, people, shared }, api, context) => {
    const found = await findArtifact(api, context, { chat, id });

    if (!found) {
      return missing(id);
    }

    const { id: place, ownerId, title } = found;

    if (ownerId !== (await requirePayer(api.conversationId))) {
      return foreign(title);
    }

    const { people: picked, problem } = await namedPeople(ownerId, people);

    if (!picked) {
      return failure(problem);
    }

    return whenApproved(
      requestApproval(api, context, {
        action: shared
          ? `Share “${title}” with ${nameList(picked)}`
          : `Stop sharing “${title}” with ${nameList(picked)}`,
        summary: [
          shared
            ? 'They can use the app and change what’s saved in it. They get your changes to it too, but can’t see its chat.'
            : 'They lose the app, unless its chat is shared with them too. What they saved in it stays.',
        ],
      }),
      'The user declined to change who it is shared with.',
      async () => {
        const now = changedPeople(await appPeople(place, id), picked, shared);

        await setAppPeople(
          ownerId,
          place,
          id,
          now.map((person) => person.id)
        );

        return {
          details: {
            app: { id, people: now.map(({ name }) => name), title },
          },
          output: text(
            now.length > 0
              ? `"${title}" (${id}) is shared with ${nameList(now)}.`
              : `"${title}" (${id}) is not shared with anyone.`
          ),
        };
      }
    );
  },
});
