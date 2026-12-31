import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { ConversationId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { and, desc, eq, isNotNull, not, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';

import { moveApps } from '../artifacts/move';
import { type Reader, type Transaction, db } from '../core/db';
import { harness } from '../core/harness';
import { toConversationId } from '../core/ids';
import { liveChatsOf, purged, withAsides } from '../core/records';
import { report } from '../core/report';
import { pruneUploads } from '../files/storage';
import { removeChatFolder } from '../sandbox/service';
import type { Purge, Trashable } from './trashable';

const table = schema.conversation;

const projectTable = schema.project;

const deletion = schema.conversationDeletion;

const outsideTrashedProject = sql`not exists (select 1 from ${projectTable} where ${projectTable.id} = ${table.projectId} and ${projectTable.deletedAt} is not null)`;

async function branched(reader: Reader, id: ConversationId) {
  const [branch] = await reader
    .select({ id: table.id })
    .from(table)
    .where(and(eq(table.parentId, id), isNotNull(table.parentEntryId)))
    .limit(1);

  return branch !== undefined;
}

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

type ChatTable = {
  [Name in keyof typeof schema]: (typeof schema)[Name] extends {
    conversationId: unknown;
  }
    ? Name
    : never;
}[keyof typeof schema];

type Kept =
  | 'app'
  | 'appHome'
  | 'appMember'
  | 'artifactPin'
  | 'backfillCheckpoint'
  | 'conversationMember'
  | 'libraryItem'
  | 'messageText'
  | 'usageEvent';

const detached = { scheduledTask: schema.scheduledTask };

const cleared = {
  appSource: schema.appSource,
  artifactState: schema.artifactState,
  scheduledRun: schema.scheduledRun,
} satisfies {
  [
    Name in Exclude<ChatTable, Kept | keyof typeof detached>
  ]: (typeof schema)[Name];
};

async function clearBranched(tx: Transaction, id: ConversationId) {
  await tx.update(table).set({ projectId: null }).where(eq(table.id, id));

  for (const held of Object.values(detached)) {
    await tx
      .update(held)
      .set({ conversationId: null })
      .where(eq(held.conversationId, id));
  }

  for (const held of Object.values(cleared)) {
    await tx.delete(held).where(eq(held.conversationId, id));
  }
}

export async function purgeChat(ownerId: string, id: ConversationId) {
  const deleted = and(eq(table.id, id), isNotNull(table.deletedAt));

  if ((await db.$count(table, deleted)) === 0) {
    return false;
  }

  const conversation = await harness().conversation(id, BACKGROUND_CONTEXT);

  await conversation?.abort(BACKGROUND_CONTEXT);

  if (conversation && (await db.$count(deletion, eq(deletion.id, id))) === 0) {
    await moveApps(ownerId, conversation, { branched: await branched(db, id) });
  }

  await removeChatFolder(ownerId, id);

  const purge = await db.transaction(async (tx) => {
    const [locked] = await tx
      .select({ workspaceId: table.workspaceId })
      .from(table)
      .where(deleted)
      .for('update');

    if (!locked) {
      return undefined;
    }

    await tx
      .insert(deletion)
      .values({ id, ownerId, workspaceId: locked.workspaceId })
      .onConflictDoNothing();

    if (await branched(tx, id)) {
      await clearBranched(tx, id);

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

async function unpurged(id: ConversationId): Promise<Purge> {
  const left = await db.$count(
    table,
    and(eq(table.id, id), not(purged(table.id)))
  );

  return { status: left > 0 ? 'kept' : 'gone' };
}

export const conversations: Trashable = {
  trash: async (ownerId, id) => {
    const rows = await db
      .update(table)
      .set({ deletedAt: new Date() })
      .where(and(withAsides(toConversationId(id)), liveChatsOf(ownerId)))
      .returning({ id: table.id });

    return rows.length > 0 ? rows.map((row) => row.id) : undefined;
  },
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
