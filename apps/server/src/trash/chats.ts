import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { ConversationId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { and, eq, isNotNull, not, sql } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';

import { type Reader, db } from '../core/db';
import { harness } from '../core/harness';
import { toConversationId } from '../core/ids';
import { liveChat } from '../core/records';
import { report } from '../core/report';
import { pruneUploads } from '../files/storage';
import { removeChatFolder } from '../sandbox/service';
import type { Trashable } from './trashable';

const table = schema.conversation;

const projectTable = schema.project;

const deletion = schema.conversationDeletion;

const outsideTrashedProject = sql`not exists (select 1 from ${projectTable} where ${projectTable.id} = ${table.projectId} and ${projectTable.deletedAt} is not null)`;

export function purged(id: AnyPgColumn) {
  return sql`exists (select 1 from ${deletion} where ${deletion.id} = ${id})`;
}

async function branched(reader: Reader, id: ConversationId) {
  const [branch] = await reader
    .select({ id: table.id })
    .from(table)
    .where(and(eq(table.parentId, id), isNotNull(table.parentEntryId)))
    .limit(1);

  return branch !== undefined;
}

function inTrash(ownerId: string) {
  return and(
    eq(table.ownerId, ownerId),
    isNotNull(table.deletedAt),
    outsideTrashedProject,
    not(purged(table.id))
  );
}

function trashed(ownerId: string, id: ConversationId) {
  return and(eq(table.id, id), inTrash(ownerId));
}

export async function purgeChat(ownerId: string, id: ConversationId) {
  const deleted = and(eq(table.id, id), isNotNull(table.deletedAt));

  if ((await db.$count(table, deleted)) === 0) {
    return false;
  }

  const conversation = await harness().conversation(id, BACKGROUND_CONTEXT);

  await conversation?.abort(BACKGROUND_CONTEXT);

  await removeChatFolder(ownerId, id);

  const purge = await db.transaction(async (tx) => {
    const [locked] = await tx
      .select({ id: table.id })
      .from(table)
      .where(deleted)
      .for('update');

    if (!locked) {
      return undefined;
    }

    await tx.insert(deletion).values({ id, ownerId }).onConflictDoNothing();

    if (await branched(tx, id)) {
      await tx.update(table).set({ projectId: null }).where(eq(table.id, id));

      await tx
        .delete(schema.artifactState)
        .where(eq(schema.artifactState.conversationId, id));

      await tx
        .update(schema.scheduledTask)
        .set({ conversationId: null })
        .where(eq(schema.scheduledTask.conversationId, id));

      await tx
        .delete(schema.scheduledRun)
        .where(eq(schema.scheduledRun.conversationId, id));

      return { parent: undefined, released: [] };
    }

    const attached = await tx
      .select({ id: schema.libraryItem.uploadId })
      .from(schema.libraryItem)
      .where(eq(schema.libraryItem.conversationId, id));

    const [row] = await tx
      .delete(table)
      .where(eq(table.id, id))
      .returning({ entryId: table.parentEntryId, parentId: table.parentId });

    return {
      parent: row?.entryId === null ? undefined : row?.parentId,
      released: attached.flatMap((upload) => upload.id ?? []),
    };
  });

  if (!purge) {
    return false;
  }

  const { parent, released } = purge;

  await pruneUploads(ownerId, released).catch(report);

  if (
    typeof parent === 'number' &&
    (await db.$count(deletion, eq(deletion.id, parent))) > 0 &&
    !(await branched(db, parent))
  ) {
    await purgeChat(ownerId, parent);
  }

  return true;
}

export const conversations: Trashable = {
  trash: async (ownerId, id) => {
    const rows = await db
      .update(table)
      .set({ deletedAt: new Date() })
      .where(liveChat(ownerId, toConversationId(id)))
      .returning({ id: table.id });

    return rows.length > 0 ? rows.map((row) => row.id) : undefined;
  },
  list: async (ownerId) => {
    const rows = await db
      .select({ deletedAt: table.deletedAt, id: table.id, title: table.title })
      .from(table)
      .where(inTrash(ownerId));

    return rows.flatMap(({ deletedAt, id, title }) =>
      deletedAt ? [{ deletedAt, id, title }] : []
    );
  },
  purge: async (ownerId, id) => {
    const [row] = await db
      .select({ id: table.id })
      .from(table)
      .where(trashed(ownerId, toConversationId(id)));

    if (!row) {
      return undefined;
    }

    return (await purgeChat(ownerId, row.id)) ? [row.id] : undefined;
  },
  restore: async (ownerId, id) => {
    const chat = trashed(ownerId, toConversationId(id));

    return db.transaction(async (tx) => {
      await tx.select({ id: table.id }).from(table).where(chat).for('update');

      const restored = await tx
        .update(table)
        .set({ deletedAt: null })
        .where(chat)
        .returning({ id: table.id });

      return restored.length > 0;
    });
  },
};
