import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { ConversationId } from '@earendil-works/pi-durable';
import {
  arr,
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
  readTool,
  requestApproval,
  str,
  text,
  waitingTool,
  whenApproved,
} from '@lab/harness';
import { ARTIFACT_TITLE_LENGTH } from '@lab/protocol/details';

import { workspacePeople } from '../chats/sharing';
import { harness } from '../core/harness';
import { toConversationId } from '../core/ids';
import { canOpen, isShared } from '../core/records';
import { requirePayer } from '../transcript/payer';
import { deleteApp } from './apps';
import { copyArtifact } from './copy';
import { chatParameter, findArtifact } from './find-app';
import { appPeople, setAppPeople } from './people';
import { restoreVersion, versionsOf } from './versions';

const PEOPLE_LIMIT = 50;

const PERSON_LENGTH = 200;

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

type Person = { id: string; name: string };

function findPerson(people: readonly Person[], name: string) {
  const wanted = name.trim().toLowerCase();

  const called = (read: (person: Person) => string | undefined) =>
    people.filter((person) => read(person)?.toLowerCase() === wanted);

  const [found, ...others] =
    [
      called((person) => person.name),
      called((person) => person.name.split(' ')[0]),
    ].find((matches) => matches.length > 0) ?? [];

  return others.length > 0 ? undefined : found;
}

const names = new Intl.ListFormat('en');

const nameList = (people: readonly Person[]) =>
  names.format(people.map(({ name }) => name));

export const share = waitingTool({
  name: 'artifact_share',
  description: descriptions.artifactShare,
  parameters: obj({
    chat: chatParameter,
    id: artifactId,
    people: arr(
      str({
        description: 'The name of someone who uses this Lab.',
        maxLength: PERSON_LENGTH,
        minLength: 1,
      }),
      { maxItems: PEOPLE_LIMIT, minItems: 1 }
    ),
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

    const others = (await workspacePeople()).filter(
      (person) => person.id !== ownerId
    );

    if (others.length === 0) {
      return failure('Nobody else uses this Lab yet.');
    }

    const chosen = people.map((name) => findPerson(others, name));

    const unknown = people.filter((_, index) => !chosen[index]);

    if (unknown.length > 0) {
      return failure(
        `No one person here is called ${names.format(unknown.map((name) => `"${name}"`))}. The others who use this Lab are ${nameList(others)}.`
      );
    }

    const picked = others.filter((person) => chosen.includes(person));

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
        const kept = (await appPeople(place, id)).filter(
          (person) => !picked.some((one) => one.id === person.id)
        );

        const now = shared ? [...kept, ...picked] : kept;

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
