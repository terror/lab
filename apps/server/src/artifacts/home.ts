import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { ConversationId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { ArtifactsDoc } from '@lab/harness';
import {
  type HomeSize,
  PHONE_WIDTH,
  SMALL_WIDTH,
  homeSizes,
} from '@lab/protocol/home';
import { and, asc, eq } from 'drizzle-orm';

import { type Transaction, db } from '../core/db';
import { harness } from '../core/harness';
import { toConversationId } from '../core/ids';
import { canOpenApp } from '../core/records';

const OLD_STEP = 736 / 6;

const OLD_GAP = 16;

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
  await db.delete(table).where(placed(userId, { artifactId, conversationId }));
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

function oldSpot({ height, width, x, y }: Row) {
  return height === null || width === null || x === null || y === null
    ? null
    : {
        height: height * OLD_STEP - OLD_GAP,
        width: width * OLD_STEP - OLD_GAP,
        x: x * OLD_STEP,
        y: y * OLD_STEP,
      };
}

function wideSpot(row: Row) {
  return row.wide ?? oldSpot(row);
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

    const wide = wideSpot(row);

    const width =
      size.width < SMALL_WIDTH ? (PHONE_WIDTH - PHONE_GAP) / 2 : PHONE_WIDTH;

    await tx
      .update(table)
      .set({
        phone: row.phone && { ...row.phone, height: size.height, width },
        size,
        wide: wide && { ...wide, ...size },
      })
      .where(placed(userId, place));
  });
}

function inOrder(rows: readonly Row[]) {
  const at = (row: Row) => wideSpot(row) ?? { x: 0, y: Infinity };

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
      await addToHome(tx, [userId], conversationId, artifactId);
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
      const spot = wideSpot(row);

      const kept = spot ? { height: spot.height, width: spot.width } : row.size;

      await tx
        .update(table)
        .set({
          height: null,
          phone: null,
          position,
          size: chosen ? homeSizes[chosen] : kept,
          wide: null,
          width: null,
          x: null,
          y: null,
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
              size: row.size,
              spots: { phone: row.phone, wide: wideSpot(row) },
              title: artifact.title,
            },
          ]
        : [];
    })
  );

  return apps.flat();
}
