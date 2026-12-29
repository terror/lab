import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { ConversationId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { ArtifactsDoc } from '@lab/harness';
import { and, asc, eq } from 'drizzle-orm';

import { type Transaction, db } from '../core/db';
import { harness } from '../core/harness';
import { toConversationId } from '../core/ids';
import { canOpenApp } from '../core/records';

export type HomePlace = {
  height: number;
  width: number;
  x: number;
  y: number;
};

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

export async function arrangeHome(
  userId: string,
  apps: readonly {
    artifactId: string;
    conversationId: number;
    place: HomePlace;
  }[]
) {
  await db.transaction(async (tx) => {
    for (const { artifactId, conversationId, place } of apps) {
      await tx
        .update(table)
        .set(place)
        .where(
          and(
            eq(table.userId, userId),
            eq(table.conversationId, toConversationId(conversationId)),
            eq(table.artifactId, artifactId)
          )
        );
    }
  });
}

function placeOf({ height, width, x, y }: typeof table.$inferSelect) {
  return height === null || width === null || x === null || y === null
    ? null
    : { height, width, x, y };
}

export async function homeApps(userId: string) {
  const rows = await db
    .select()
    .from(table)
    .where(eq(table.userId, userId))
    .orderBy(asc(table.addedAt), asc(table.conversationId));

  const apps = await Promise.all(
    rows.map(async (row) => {
      const { artifactId, conversationId } = row;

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
        ? [
            {
              artifactId,
              conversationId,
              place: placeOf(row),
              title: artifact.title,
            },
          ]
        : [];
    })
  );

  return apps.flat();
}
