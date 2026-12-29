import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { ConversationId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { ArtifactsDoc } from '@lab/harness';
import { and, asc, eq } from 'drizzle-orm';

import { type Transaction, db } from '../core/db';
import { harness } from '../core/harness';
import { toConversationId } from '../core/ids';
import { canOpenApp } from '../core/records';

const OLD_STEP = 736 / 6;

const OLD_GAP = 16;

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

export async function onHome(userId: string) {
  const rows = await db
    .select({
      artifactId: table.artifactId,
      conversationId: table.conversationId,
    })
    .from(table)
    .where(eq(table.userId, userId));

  return new Set(
    rows.map(
      ({ artifactId, conversationId }) => `${conversationId}/${artifactId}`
    )
  );
}

export async function arrangeHome(
  userId: string,
  screen: 'phone' | 'wide',
  apps: readonly {
    artifactId: string;
    conversationId: number;
    spot: schema.HomeSpot;
  }[]
) {
  await db.transaction(async (tx) => {
    for (const { artifactId, conversationId, spot } of apps) {
      await tx
        .update(table)
        .set({ [screen]: spot })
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

function oldSpot({ height, width, x, y }: typeof table.$inferSelect) {
  return height === null || width === null || x === null || y === null
    ? null
    : {
        height: height * OLD_STEP - OLD_GAP,
        width: width * OLD_STEP - OLD_GAP,
        x: x * OLD_STEP,
        y: y * OLD_STEP,
      };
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
              spots: { phone: row.phone, wide: row.wide ?? oldSpot(row) },
              title: artifact.title,
            },
          ]
        : [];
    })
  );

  return apps.flat();
}
