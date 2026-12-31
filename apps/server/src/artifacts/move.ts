import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { Conversation, ConversationId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { type Artifact, ArtifactsDoc, artifactVersions } from '@lab/harness';
import { LIBRARY_IMAGE } from '@lab/protocol/images';
import { and, eq, inArray } from 'drizzle-orm';

import { currentAgent } from '../chats/model';
import { type Transaction, db } from '../core/db';
import { harness } from '../core/harness';
import { requireChat } from '../core/records';
import { readOutside } from '../transcript/outside';
import { appPipeline, appTables } from './apps';
import { startAppChat, withChatImages } from './copy';

const chats = schema.conversation;

const followers = schema.conversationMember;

const images = schema.libraryItem;

async function usedApps(id: ConversationId) {
  await appPipeline.flush();

  const rows = await Promise.all(
    [schema.app, schema.appHome, schema.appMember, schema.artifactPin].map(
      (table) =>
        db
          .select({ artifactId: table.artifactId })
          .from(table)
          .where(eq(table.conversationId, id))
    )
  );

  return new Set(rows.flat().map(({ artifactId }) => artifactId));
}

async function moveRows(
  tx: Transaction,
  artifactId: string,
  from: ConversationId,
  to: ConversationId
) {
  for (const table of appTables) {
    await tx
      .update(table)
      .set({ conversationId: to })
      .where(
        and(eq(table.conversationId, from), eq(table.artifactId, artifactId))
      );
  }

  await tx
    .delete(schema.app)
    .where(
      and(
        eq(schema.app.conversationId, from),
        eq(schema.app.artifactId, artifactId)
      )
    );
}

async function moveApp(
  ownerId: string,
  conversation: Conversation,
  artifactId: string,
  artifact: Artifact,
  { branched }: { branched: boolean }
) {
  const { id } = conversation;

  const [chat] = await db
    .select({ agent: chats.agent, sharedAt: chats.sharedAt })
    .from(chats)
    .where(eq(chats.id, id));

  const shared = Boolean(chat?.sharedAt);

  const versions = await conversation.commit(
    (tx) => artifactVersions(tx, id, artifactId),
    BACKGROUND_CONTEXT
  );

  const safe = async <T extends Artifact>(version: T) =>
    shared
      ? { ...version, content: await withChatImages(version.content, id) }
      : version;

  const to = await startAppChat(ownerId, artifactId, await safe(artifact), {
    agent: chat?.agent ?? undefined,
    aside: true,
    at: versions.at(-1)?.at ?? Date.now(),
    chosen: await currentAgent(conversation),
    earlier: await Promise.all(versions.slice(0, -1).map(safe)),
    outside: shared || (await readOutside(id, BACKGROUND_CONTEXT)),
    reply: 'Here it is. What would you like to change?',
    request: `Keep the app “${artifact.title}” from a chat I deleted.`,
    workspaceId: (await requireChat(id)).workspaceId,
  });

  const shown = [artifact, ...versions].flatMap(({ content }) =>
    Array.from(content.matchAll(LIBRARY_IMAGE), ([, image]) => Number(image))
  );

  await db.transaction(async (tx) => {
    const people = shared
      ? await tx
          .select({ userId: followers.userId })
          .from(followers)
          .where(eq(followers.conversationId, id))
      : [];

    if (people.length > 0) {
      await tx
        .insert(schema.appMember)
        .values(
          people.map(({ userId }) => ({
            artifactId,
            conversationId: id,
            userId,
          }))
        )
        .onConflictDoNothing();
    }

    await moveRows(tx, artifactId, id, to);

    if (!branched) {
      await tx
        .update(images)
        .set({ conversationId: to })
        .where(
          and(
            eq(images.conversationId, id),
            eq(images.kind, 'image'),
            inArray(images.id, shown)
          )
        );
    }
  });
}

export async function moveApps(
  ownerId: string,
  conversation: Conversation,
  options: { branched: boolean }
) {
  const doc = await harness().snapshot(
    ArtifactsDoc,
    conversation.id,
    BACKGROUND_CONTEXT
  );

  for (const artifactId of await usedApps(conversation.id)) {
    const artifact = doc?.artifacts[artifactId];

    if (artifact) {
      await moveApp(ownerId, conversation, artifactId, artifact, options);
    }
  }
}
