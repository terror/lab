import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { ConversationId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { ArtifactsDoc } from '@lab/harness';
import { and, asc, eq } from 'drizzle-orm';

import { type Transaction, db } from '../core/db';
import { harness } from '../core/harness';
import { canOpenApp } from '../core/records';

const table = schema.appHome;

export async function addToHome(
  client: Pick<Transaction, 'insert'>,
  people: readonly string[],
  conversationId: ConversationId,
  artifactId: string
) {
  if (people.length > 0) {
    await client
      .insert(table)
      .values(people.map((userId) => ({ artifactId, conversationId, userId })))
      .onConflictDoNothing();
  }
}

export async function removeFromHome(
  userId: string,
  conversationId: ConversationId,
  artifactId: string
) {
  await db
    .delete(table)
    .where(
      and(
        eq(table.userId, userId),
        eq(table.conversationId, conversationId),
        eq(table.artifactId, artifactId)
      )
    );
}

export async function homeApps(userId: string) {
  const rows = await db
    .select({
      artifactId: table.artifactId,
      conversationId: table.conversationId,
    })
    .from(table)
    .where(eq(table.userId, userId))
    .orderBy(asc(table.addedAt), asc(table.conversationId));

  const apps = await Promise.all(
    rows.map(async ({ artifactId, conversationId }) => {
      if (!(await canOpenApp(userId, conversationId, artifactId))) {
        return [];
      }

      const doc = await harness().snapshot(
        ArtifactsDoc,
        conversationId,
        BACKGROUND_CONTEXT
      );

      const artifact = doc?.artifacts[artifactId];

      return artifact
        ? [{ artifactId, conversationId, title: artifact.title }]
        : [];
    })
  );

  return apps.flat();
}
