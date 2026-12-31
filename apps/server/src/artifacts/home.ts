import type { ConversationId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import {
  type HomeSize,
  PHONE_WIDTH,
  SMALL_WIDTH,
  homeSizes,
} from '@lab/protocol/home';
import { and, asc, eq } from 'drizzle-orm';

import { type Transaction, db } from '../core/db';
import { toConversationId } from '../core/ids';
import { canOpenApp } from '../core/records';
import { readArtifact } from '../transcript/artifacts';

const PHONE_GAP = 16;

const table = schema.appHome;

type Row = typeof table.$inferSelect;

type Place = { artifactId: string; conversationId: ConversationId };

const added = [
  asc(table.position),
  asc(table.addedAt),
  asc(table.conversationId),
];

function placed(userId: string, { artifactId, conversationId }: Place) {
  return and(
    eq(table.userId, userId),
    eq(table.conversationId, conversationId),
    eq(table.artifactId, artifactId)
  );
}

export async function addToHomes(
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

export function addToHome(
  userId: string,
  conversationId: ConversationId,
  artifactId: string
) {
  return addToHomes(db, [userId], conversationId, artifactId);
}

export async function removeFromHome(
  userId: string,
  conversationId: ConversationId,
  artifactId: string
) {
  const [removed] = await db
    .delete(table)
    .where(placed(userId, { artifactId, conversationId }))
    .returning({ id: table.artifactId });

  return removed;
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
          placed(userId, {
            artifactId,
            conversationId: toConversationId(conversationId),
          })
        );
    }
  });
}

export async function sizeOnHome(userId: string, place: Place, name: HomeSize) {
  const size = homeSizes[name];

  await db.transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(table)
      .where(placed(userId, place))
      .for('update');

    if (!row) {
      return;
    }

    const width =
      size.width < SMALL_WIDTH ? (PHONE_WIDTH - PHONE_GAP) / 2 : PHONE_WIDTH;

    await tx
      .update(table)
      .set({
        phone: row.phone && { ...row.phone, height: size.height, width },
        size,
        wide: row.wide && { ...row.wide, ...size },
      })
      .where(placed(userId, place));
  });
}

function inOrder(rows: readonly Row[]) {
  const at = (row: Row) => row.wide ?? { x: 0, y: Infinity };

  return rows.toSorted((a, b) => {
    const [first, second] = [at(a), at(b)];

    return first.y === second.y ? first.x - second.x : first.y - second.y;
  });
}

function rank(first: readonly Place[], { artifactId, conversationId }: Row) {
  const index = first.findIndex(
    (place) =>
      place.artifactId === artifactId && place.conversationId === conversationId
  );

  return index === -1 ? first.length : index;
}

export async function orderHome(
  userId: string,
  first: readonly (Place & { size?: HomeSize })[]
) {
  await db.transaction(async (tx) => {
    for (const { artifactId, conversationId } of first) {
      await addToHomes(tx, [userId], conversationId, artifactId);
    }

    const rows = await tx
      .select()
      .from(table)
      .where(eq(table.userId, userId))
      .orderBy(...added)
      .for('update');

    const ordered = inOrder(rows).toSorted(
      (a, b) => rank(first, a) - rank(first, b)
    );

    for (const [position, row] of ordered.entries()) {
      const chosen = first[rank(first, row)]?.size;

      const kept = row.wide
        ? { height: row.wide.height, width: row.wide.width }
        : row.size;

      await tx
        .update(table)
        .set({
          phone: null,
          position,
          size: chosen ? homeSizes[chosen] : kept,
          wide: null,
        })
        .where(placed(userId, row));
    }
  });
}

export async function homeApps(userId: string) {
  const rows = await db
    .select()
    .from(table)
    .where(eq(table.userId, userId))
    .orderBy(...added);

  const apps = await Promise.all(
    rows.map(async (row) => {
      const { artifactId, conversationId } = row;

      if (!(await canOpenApp(userId, conversationId, artifactId))) {
        return [];
      }

      const artifact = await readArtifact(conversationId, artifactId);

      return artifact
        ? [
            {
              artifactId,
              conversationId,
              size: row.size,
              spots: { phone: row.phone, wide: row.wide },
              title: artifact.title,
            },
          ]
        : [];
    })
  );

  return apps.flat();
}
