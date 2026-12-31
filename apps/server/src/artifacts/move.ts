import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { Conversation, ConversationId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { type Artifact, ArtifactsDoc, artifactVersions } from '@lab/harness';
import { and, eq } from 'drizzle-orm';

import { readChat } from '../chats/actions';
import { currentAgent } from '../chats/model';
import { type Transaction, db, lockChat } from '../core/db';
import { harness } from '../core/harness';
import { requireChat } from '../core/records';
import { readOutside } from '../transcript/outside';
import { appPipeline, appTables, usedApps } from './apps';
import { copyChatImages, startAppChat, withChatImages } from './copy';

const chats = schema.conversation;

const followers = schema.conversationMember;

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

async function keepApp(
  conversation: Conversation,
  artifactId: string,
  artifact: Artifact,
  shared: boolean
) {
  const { id } = conversation;

  const versions = await conversation.commit(
    (tx) => artifactVersions(tx, id, artifactId),
    BACKGROUND_CONTEXT
  );

  const safe = async <T extends Artifact>(version: T) =>
    shared
      ? { ...version, content: await withChatImages(version.content, id) }
      : version;

  const [kept, ...earlier] = await Promise.all([
    safe(artifact),
    ...versions.map(safe),
  ]);

  const { images, withCopies } = await copyChatImages(
    id,
    [kept, ...earlier].map(({ content }) => content)
  );

  return {
    artifact: { ...kept, content: withCopies(kept.content) },
    artifactId,
    images,
    versions: earlier.map((version) => ({
      ...version,
      content: withCopies(version.content),
    })),
  };
}

async function moveApp(
  ownerId: string,
  conversation: Conversation,
  {
    artifact,
    artifactId,
    images,
    versions,
  }: Awaited<ReturnType<typeof keepApp>>,
  { agent, shared }: { agent?: string; shared: boolean }
) {
  const { id } = conversation;

  const to = await startAppChat(ownerId, artifactId, artifact, {
    agent,
    aside: true,
    at: versions.at(-1)?.at ?? Date.now(),
    chosen: await currentAgent(conversation),
    earlier: versions.slice(0, -1),
    images,
    limited: false,
    outside: shared || (await readOutside(id, BACKGROUND_CONTEXT)),
    reply: 'Here it is. What would you like to change?',
    request: `Keep the app “${artifact.title}” from a chat I deleted.`,
    workspaceId: (await requireChat(id)).workspaceId,
  });

  await db.transaction(async (tx) => {
    await lockChat(tx, id);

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
  });

  await readChat(ownerId, to);
}

export async function moveApps(ownerId: string, conversation: Conversation) {
  const { id } = conversation;

  const doc = await harness().snapshot(ArtifactsDoc, id, BACKGROUND_CONTEXT);

  const [chat] = await db
    .select({ agent: chats.agent, sharedAt: chats.sharedAt })
    .from(chats)
    .where(eq(chats.id, id));

  const shared = Boolean(chat?.sharedAt);

  await appPipeline.flush();

  for (const artifactId of await usedApps(db, id)) {
    const artifact = doc?.artifacts[artifactId];

    if (artifact) {
      const app = await keepApp(conversation, artifactId, artifact, shared);

      await moveApp(ownerId, conversation, app, {
        agent: chat?.agent ?? undefined,
        shared,
      });
    }
  }
}
