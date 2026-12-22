import type { ConversationId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';

import { db } from '../core/db';
import { reserveStorage } from '../files/storage';
import { STORE_KEY_LIMIT } from '../lengths';

const table = schema.artifactState;

function saved(conversationId: ConversationId, artifactId: string) {
  return and(
    eq(table.conversationId, conversationId),
    eq(table.artifactId, artifactId)
  );
}

function entry(
  conversationId: ConversationId,
  artifactId: string,
  key: string
) {
  return and(saved(conversationId, artifactId), eq(table.key, key));
}

export function readValues(conversationId: ConversationId, artifactId: string) {
  return db
    .select({ key: table.key, value: table.value })
    .from(table)
    .where(saved(conversationId, artifactId))
    .orderBy(asc(table.key));
}

export async function readValue(
  conversationId: ConversationId,
  artifactId: string,
  key: string
) {
  const [row] = await db
    .select({ value: table.value })
    .from(table)
    .where(entry(conversationId, artifactId, key));

  return row?.value ?? null;
}

export function saveValue(
  ownerId: string,
  conversationId: ConversationId,
  artifactId: string,
  { key, value }: { key: string; value: string }
) {
  return db.transaction(async (tx) => {
    await tx
      .select({ id: schema.user.id })
      .from(schema.user)
      .where(eq(schema.user.id, ownerId))
      .for('update');

    const [existing] = await tx
      .select({
        bytes:
          sql`octet_length(${table.key}) + octet_length(${table.value})`.mapWith(
            Number
          ),
      })
      .from(table)
      .where(entry(conversationId, artifactId, key));

    if (
      !existing &&
      (await tx.$count(table, saved(conversationId, artifactId))) >=
        STORE_KEY_LIMIT
    ) {
      throw new HTTPException(400, {
        message: `An artifact can save up to ${STORE_KEY_LIMIT} keys.`,
      });
    }

    await reserveStorage(
      tx,
      ownerId,
      Buffer.byteLength(key) + Buffer.byteLength(value) - (existing?.bytes ?? 0)
    );

    await tx
      .insert(table)
      .values({ artifactId, conversationId, key, ownerId, value })
      .onConflictDoUpdate({
        set: { value },
        target: [table.conversationId, table.artifactId, table.key],
      });
  });
}

export async function copyValues(
  ownerId: string,
  from: ConversationId,
  to: ConversationId,
  artifactIds: string[]
) {
  if (artifactIds.length === 0) {
    return;
  }

  await db.transaction(async (tx) => {
    const rows = await tx
      .select({
        artifactId: table.artifactId,
        key: table.key,
        value: table.value,
      })
      .from(table)
      .where(
        and(
          eq(table.conversationId, from),
          inArray(table.artifactId, artifactIds)
        )
      );

    if (rows.length === 0) {
      return;
    }

    await reserveStorage(
      tx,
      ownerId,
      rows.reduce(
        (bytes, { key, value }) =>
          bytes + Buffer.byteLength(key) + Buffer.byteLength(value),
        0
      )
    );

    await tx
      .insert(table)
      .values(rows.map((row) => ({ ...row, conversationId: to, ownerId })));
  });
}

export async function deleteValue(
  conversationId: ConversationId,
  artifactId: string,
  key: string
) {
  await db.delete(table).where(entry(conversationId, artifactId, key));
}
