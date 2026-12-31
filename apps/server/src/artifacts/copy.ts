import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import {
  AssistantEntry,
  type ConversationId,
  type EntryRecord,
  ToolResultEntry,
} from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { AppEntry, type Artifact, ArtifactsDoc } from '@lab/harness';
import { LIBRARY_IMAGE } from '@lab/protocol/images';
import { MESSAGE_KIND } from '@lab/protocol/schemas';
import { type SQL, and, eq, inArray } from 'drizzle-orm';

import { copySources } from '../app-data/sources';
import { readChat } from '../chats/actions';
import { type Place, startChat } from '../chats/start';
import { db } from '../core/db';
import { harness } from '../core/harness';
import { isShared, requireChat } from '../core/records';
import { reserveStorage } from '../files/storage';
import { reserveLibraryId } from '../library/service';
import { chosenChange, models } from '../models/models';
import { lineage, within } from '../transcript/lineage';
import type { MessageData } from '../transcript/message-entry';
import { OUTSIDE_CALL_ID, readOutside } from '../transcript/outside';

const table = schema.libraryItem;

const free = {
  cacheRead: 0,
  cacheWrite: 0,
  cost: { cacheRead: 0, cacheWrite: 0, input: 0, output: 0, total: 0 },
  input: 0,
  output: 0,
  totalTokens: 0,
};

export async function withChatImages(content: string, chatId: ConversationId) {
  const items = await db
    .select({ id: table.id })
    .from(table)
    .where(within(await lineage(chatId), table));

  const shown = new Set(items.map(({ id }) => id));

  return content.replaceAll(LIBRARY_IMAGE, (image, id: string) =>
    shown.has(Number(id)) ? image : 'lab-image:0'
  );
}

function imagesIn(content: string) {
  return Array.from(content.matchAll(LIBRARY_IMAGE), ([, id]) => Number(id));
}

function findImages(ids: number[], where: SQL | undefined) {
  return db
    .select({
      content: table.content,
      createdAt: table.createdAt,
      id: table.id,
      kind: table.kind,
      mimeType: table.mimeType,
      name: table.name,
      size: table.size,
    })
    .from(table)
    .where(and(inArray(table.id, ids), eq(table.kind, 'image'), where));
}

async function openImages(
  ownerId: string,
  chatId: ConversationId,
  ids: number[]
) {
  return findImages(
    ids,
    (await isShared(chatId))
      ? within(await lineage(chatId), table)
      : eq(table.ownerId, ownerId)
  );
}

async function copiesOf(images: Awaited<ReturnType<typeof findImages>>) {
  return new Map(
    await Promise.all(
      images.map(
        async ({ id, ...image }) =>
          [id, { ...image, id: await reserveLibraryId() }] as const
      )
    )
  );
}

export async function copyChatImages(
  chatId: ConversationId,
  contents: readonly string[]
) {
  const copies = await copiesOf(
    await findImages(
      contents.flatMap(imagesIn),
      within(await lineage(chatId), table)
    )
  );

  return {
    images: Array.from(copies.values()),
    withCopies: (content: string) =>
      content.replaceAll(LIBRARY_IMAGE, (image, id: string) => {
        const copy = copies.get(Number(id));

        return copy ? `lab-image:${copy.id}` : image;
      }),
  };
}

export async function appImage(
  ownerId: string,
  chatId: ConversationId,
  content: string,
  image: number
) {
  if (!imagesIn(content).includes(image)) {
    return undefined;
  }

  const [item] = await openImages(ownerId, chatId, [image]);

  return item;
}

async function copyImages(
  ownerId: string,
  chatId: ConversationId,
  content: string
) {
  const images = await openImages(ownerId, chatId, imagesIn(content));

  const copies = await copiesOf(images);

  return {
    content: content.replaceAll(
      LIBRARY_IMAGE,
      (_, id: string) => `lab-image:${copies.get(Number(id))?.id ?? 0}`
    ),
    images: Array.from(copies.values(), (image) => ({
      ...image,
      createdAt: new Date(),
    })),
  };
}

function saveImages(
  ownerId: string,
  { conversationId, id: entryId }: EntryRecord,
  images: Awaited<ReturnType<typeof copyImages>>['images'],
  limited: boolean
) {
  if (images.length === 0) {
    return undefined;
  }

  return db.transaction(async (tx) => {
    if (limited) {
      await reserveStorage(
        tx,
        ownerId,
        images.reduce((total, { size }) => total + size, 0)
      );
    }

    await tx
      .insert(table)
      .overridingSystemValue()
      .values(
        images.map((image, position) => ({
          ...image,
          conversationId,
          entryId,
          ownerId,
          position,
        }))
      );
  });
}

type Version = Artifact & { at: number };

export async function startAppChat(
  userId: string,
  id: string,
  { content, kit, title, version }: Artifact,
  {
    agent,
    at,
    chosen,
    earlier = [],
    images = [],
    limited = true,
    outside,
    place,
    reply,
    request,
    workspaceId,
  }: {
    agent?: string;
    at: number;
    chosen?: Awaited<ReturnType<typeof chosenChange>>;
    earlier?: readonly Version[];
    images?: Parameters<typeof saveImages>[2];
    limited?: boolean;
    outside: boolean;
    place?: Place;
    reply: string;
    request: string;
    workspaceId: number;
  }
) {
  const { model, thinkingLevel } = chosen ?? (await chosenChange(workspaceId));

  const conversation = await harness().createConversation(
    {
      agent: { model, thinkingLevel },
      ownership: { kind: 'ownerless' },
    },
    BACKGROUND_CONTEXT
  );

  const callId = outside ? OUTSIDE_CALL_ID : 'own-copy';

  const answer = {
    api: models.getModel(model.provider, model.modelId)?.api ?? '',
    model: model.modelId,
    provider: model.provider,
    role: 'assistant' as const,
    timestamp: at,
    usage: free,
  };

  return startChat(
    userId,
    conversation,
    { agent, place, title, workspaceId },
    async () => {
      const first = await conversation.commit(async (tx) => {
        const shown = { ...(kit === undefined ? {} : { kit }), version };

        (await tx.doc(ArtifactsDoc, conversation.id)).artifacts = {
          [id]: { content, kind: 'html', title, ...shown },
        };

        const versions: EntryRecord[] = [];

        for (const { kind: _, ...change } of earlier) {
          versions.push(
            await tx.appendEntry(AppEntry, conversation.id, {
              data: { ...change, id },
            })
          );
        }

        const asked = await tx.appendEntry(conversation.id, {
          data: { files: [], text: request } satisfies MessageData,
          kind: MESSAGE_KIND,
          model: [{ content: request, role: 'user', timestamp: at }],
        });

        await tx.appendEntry(AssistantEntry, conversation.id, {
          model: [
            {
              ...answer,
              content: [
                {
                  arguments: { content, id, title },
                  id: callId,
                  name: 'artifact_create',
                  type: 'toolCall',
                },
              ],
              stopReason: 'toolUse',
            },
          ],
        });

        await tx.appendEntry(ToolResultEntry, conversation.id, {
          data: { diagnostics: [] },
          model: [
            {
              content: [
                {
                  text: `Showed a copy of the artifact "${title}" (${id}, version ${version}) to the user.`,
                  type: 'text',
                },
              ],
              details: { id, size: content.length, title, ...shown },
              isError: false,
              role: 'toolResult',
              timestamp: at,
              toolCallId: callId,
              toolName: 'artifact_create',
            },
          ],
        });

        await tx.appendEntry(AssistantEntry, conversation.id, {
          model: [
            {
              ...answer,
              content: [{ text: reply, type: 'text' }],
              stopReason: 'stop',
            },
          ],
        });

        return versions[0] ?? asked;
      }, BACKGROUND_CONTEXT);

      await saveImages(userId, first, images, limited);
    }
  );
}

export async function copyArtifact(
  userId: string,
  {
    id: from,
    ownerId,
    shared,
  }: { id: ConversationId; ownerId: string; shared: boolean },
  id: string,
  artifact: Artifact
) {
  const joint = shared || ownerId !== userId;

  const { content, images } = await copyImages(ownerId, from, artifact.content);

  const conversationId = await startAppChat(
    userId,
    id,
    { ...artifact, content, version: 1 },
    {
      at: Date.now(),
      images,
      outside: joint || (await readOutside(from, BACKGROUND_CONTEXT)),
      reply: 'Here’s your own copy. What would you like to change?',
      request: `Make my own copy of the app “${artifact.title}”.`,
      workspaceId: (await requireChat(from)).workspaceId,
    }
  );

  await copySources(userId, from, conversationId, [id]);

  await readChat(userId, conversationId);

  return conversationId;
}
