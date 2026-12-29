import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import {
  AssistantEntry,
  type ConversationId,
  ToolResultEntry,
} from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { type Artifact, ArtifactsDoc } from '@lab/harness';
import { LIBRARY_IMAGE } from '@lab/protocol/images';
import { MESSAGE_KIND } from '@lab/protocol/schemas';
import { and, eq } from 'drizzle-orm';

import { readChat, startChat } from '../chats/actions';
import { db } from '../core/db';
import { harness } from '../core/harness';
import { isShared } from '../core/records';
import { modelChange, requireDefaultModel } from '../models/models';
import { lineage, within } from '../transcript/lineage';
import type { MessageData } from '../transcript/message-entry';
import { OUTSIDE_CALL_ID } from '../transcript/outside';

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
    .select({ id: schema.libraryItem.id })
    .from(schema.libraryItem)
    .where(within(await lineage(chatId), schema.libraryItem));

  const shown = new Set(items.map(({ id }) => id));

  return content.replaceAll(LIBRARY_IMAGE, (image, id: string) =>
    shown.has(Number(id)) ? image : 'lab-image:0'
  );
}

export async function appImage(
  ownerId: string,
  chatId: ConversationId,
  content: string,
  image: number
) {
  const shown = Array.from(content.matchAll(LIBRARY_IMAGE), ([, id]) =>
    Number(id)
  );

  if (!shown.includes(image)) {
    return undefined;
  }

  const table = schema.libraryItem;

  const [item] = await db
    .select({ content: table.content, mimeType: table.mimeType })
    .from(table)
    .where(
      and(
        eq(table.id, image),
        eq(table.kind, 'image'),
        (await isShared(chatId))
          ? within(await lineage(chatId), table)
          : eq(table.ownerId, ownerId)
      )
    );

  return item;
}

export async function copyArtifact(
  userId: string,
  id: string,
  { content, kit, title }: Artifact,
  outside: boolean
) {
  const { model, thinkingLevel } = await requireDefaultModel();

  const conversation = await harness().createConversation(
    {
      agent: modelChange(model, thinkingLevel),
      ownership: { kind: 'ownerless' },
    },
    BACKGROUND_CONTEXT
  );

  const timestamp = Date.now();

  const callId = outside ? OUTSIDE_CALL_ID : 'own-copy';

  const reply = {
    api: model.api,
    model: model.id,
    provider: model.provider,
    role: 'assistant' as const,
    timestamp,
    usage: free,
  };

  const request = `Make my own copy of the app “${title}”.`;

  await startChat(userId, conversation, { title }, () =>
    conversation.commit(async (tx) => {
      const version = { ...(kit === undefined ? {} : { kit }), version: 1 };

      (await tx.doc(ArtifactsDoc, conversation.id)).artifacts = {
        [id]: { content, kind: 'html', title, ...version },
      };

      await tx.appendEntry(conversation.id, {
        data: { files: [], text: request } satisfies MessageData,
        kind: MESSAGE_KIND,
        model: [{ content: request, role: 'user', timestamp }],
      });

      await tx.appendEntry(AssistantEntry, conversation.id, {
        model: [
          {
            ...reply,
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
                text: `Showed a copy of the artifact "${title}" (${id}, version 1) to the user.`,
                type: 'text',
              },
            ],
            details: { id, size: content.length, title, ...version },
            isError: false,
            role: 'toolResult',
            timestamp,
            toolCallId: callId,
            toolName: 'artifact_create',
          },
        ],
      });

      await tx.appendEntry(AssistantEntry, conversation.id, {
        model: [
          {
            ...reply,
            content: [
              {
                text: 'Here’s your own copy. What would you like to change?',
                type: 'text',
              },
            ],
            stopReason: 'stop',
          },
        ],
      });
    }, BACKGROUND_CONTEXT)
  );

  await readChat(userId, conversation.id);

  return conversation.id;
}
