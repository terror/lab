import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { ConversationId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { and, desc, eq, isNotNull, not, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';

import { moveApps } from '../artifacts/move';
import { lockChats, removeChat } from '../chats/removal';
import { db, lockOwner } from '../core/db';
import { harness } from '../core/harness';
import { toConversationId } from '../core/ids';
import { purged, withAsides } from '../core/records';
import { report } from '../core/report';
import { pruneUploads } from '../files/storage';
import { flushLibrary } from '../library/items';
import { removeChatFolder } from '../sandbox/service';
import { lineage } from '../transcript/lineage';
import type { Purge, Trashable } from './trashable';

const table = schema.conversation;

const projectTable = schema.project;

const deletion = schema.conversationDeletion;

const outsideTrashedProject = sql`not exists (select 1 from ${projectTable} where ${projectTable.id} = ${table.projectId} and ${projectTable.deletedAt} is not null)`;

const original = alias(table, 'original');

const withOriginal = sql`(${table.aside} and exists (select 1 from ${table} ${original} where ${original.id} = ${table.openedInId} and ${original.deletedAt} = ${table.deletedAt}))`;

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

function trashedWith(ownerId: string, id: ConversationId, deletedAt: Date) {
  return and(
    withAsides(id),
    eq(table.ownerId, ownerId),
    eq(table.deletedAt, deletedAt)
  );
}

export async function purgeChat(ownerId: string, id: ConversationId) {
  const deleted = and(eq(table.id, id), isNotNull(table.deletedAt));

  if ((await db.$count(table, deleted)) === 0) {
    return false;
  }

  const conversation = await harness().conversation(id, BACKGROUND_CONTEXT);

  await conversation?.abort(BACKGROUND_CONTEXT);
  await flushLibrary();

  if (conversation && (await db.$count(deletion, eq(deletion.id, id))) === 0) {
    await moveApps(ownerId, conversation);
  }

  await removeChatFolder(ownerId, id);

  const segments = await lineage(id);

  const attached = await db.transaction(async (tx) => {
    await lockOwner(tx, ownerId);
    await lockChats(tx, segments);

    const [chat] = await tx
      .select({ workspaceId: table.workspaceId })
      .from(table)
      .where(deleted);

    if (!chat) {
      return undefined;
    }

    await tx
      .insert(deletion)
      .values({ id, ownerId, workspaceId: chat.workspaceId })
      .onConflictDoNothing();

    return removeChat(tx, id);
  });

  if (!attached) {
    return false;
  }

  await pruneUploads(ownerId, attached).catch(report);

  return true;
}

async function unpurged(id: ConversationId): Promise<Purge> {
  const left = await db.$count(
    table,
    and(eq(table.id, id), not(purged(table.id)))
  );

  return { status: left > 0 ? 'kept' : 'gone' };
}

export const conversations: Trashable = {
  list: async (ownerId) => {
    const rows = await db
      .select({ deletedAt: table.deletedAt, id: table.id, title: table.title })
      .from(table)
      .where(and(inTrash(ownerId), not(withOriginal)));

    return rows.flatMap(({ deletedAt, id, title }) =>
      deletedAt ? [{ deletedAt, id, title }] : []
    );
  },
  purge: async (ownerId, id) => {
    const chat = toConversationId(id);

    const [row] = await db
      .select({ deletedAt: table.deletedAt })
      .from(table)
      .where(trashed(ownerId, chat));

    if (!row?.deletedAt) {
      return unpurged(chat);
    }

    const rows = await db
      .select({ id: table.id })
      .from(table)
      .where(trashedWith(ownerId, chat, row.deletedAt))
      .orderBy(desc(table.id));

    for (const { id: purging } of rows) {
      if (!(await purgeChat(ownerId, purging))) {
        return unpurged(chat);
      }
    }

    return {
      chats: rows.map(({ id: purgedId }) => purgedId),
      status: 'purged',
    };
  },
  restore: async (ownerId, id) => {
    const chat = toConversationId(id);

    return db.transaction(async (tx) => {
      await lockOwner(tx, ownerId);

      const [row] = await tx
        .select({ deletedAt: table.deletedAt })
        .from(table)
        .where(trashed(ownerId, chat))
        .for('update');

      if (!row?.deletedAt) {
        return false;
      }

      const restored = await tx
        .update(table)
        .set({ deletedAt: null })
        .where(
          and(trashedWith(ownerId, chat, row.deletedAt), not(purged(table.id)))
        )
        .returning({ id: table.id });

      return restored.some((restoredChat) => restoredChat.id === chat);
    });
  },
};
