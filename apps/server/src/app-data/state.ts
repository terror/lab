import type { ConversationId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { STORE_KEY_LIMIT } from '@lab/protocol/lengths';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';

import { db, lockOwner } from '../core/db';
import { reserveStorage } from '../files/storage';
import { announceSave } from './saves';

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

export async function saveValue(
  { ownerId, userId }: { ownerId: string; userId: string },
  conversationId: ConversationId,
  artifactId: string,
  { base, key, value }: { base?: string | null; key: string; value: string }
) {
  const result = await db.transaction(async (tx) => {
    await lockOwner(tx, ownerId);

    const [existing] = await tx
      .select({ value: table.value })
      .from(table)
      .where(entry(conversationId, artifactId, key));

    const current = existing?.value ?? null;

    if (base !== undefined && base !== current) {
      return { saved: false, value: current };
    }

    if (
      !existing &&
      (await tx.$count(table, saved(conversationId, artifactId))) >=
        STORE_KEY_LIMIT
    ) {
      throw new HTTPException(400, {
        message: `An app can save up to ${STORE_KEY_LIMIT} keys.`,
      });
    }

    const before = existing
      ? Buffer.byteLength(key) + Buffer.byteLength(existing.value)
      : 0;

    await reserveStorage(
      tx,
      ownerId,
      Buffer.byteLength(key) + Buffer.byteLength(value) - before,
      userId
    );

    await tx
      .insert(table)
      .values({ artifactId, conversationId, key, ownerId, value })
      .onConflictDoUpdate({
        set: { value },
        target: [table.conversationId, table.artifactId, table.key],
      });

    return { saved: true, value };
  });

  if (result.saved) {
    announceSave(conversationId, { artifactId, key });
  }

  return result;
}

export async function changeValue(
  people: { ownerId: string; userId: string },
  conversationId: ConversationId,
  artifactId: string,
  key: string,
  change: (value: string | null) => { error: string } | { value: string }
) {
  for (;;) {
    const base = await readValue(conversationId, artifactId, key);

    const next = change(base);

    if ('error' in next) {
      return next;
    }

    const { saved: done, value } = await saveValue(
      people,
      conversationId,
      artifactId,
      { base, key, value: next.value }
    );

    if (done) {
      return { value };
    }
  }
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

  announceSave(conversationId, { artifactId, key });
}
