import { schema } from '@lab/db';
import { userDocs } from '@lab/harness';
import { and, desc, eq, isNotNull } from 'drizzle-orm';

import { type Reader, db, lockOwner } from '../core/db';
import { report } from '../core/report';
import { changeUserDoc } from '../core/user-docs';
import { pruneUploads } from '../files/storage';
import { removeProjectMemories } from '../memory/service';
import { restoreProject } from '../projects/service';
import { purgeChat } from './chats';
import type { Purge, Trashable } from './trashable';

const table = schema.conversation;

const projectTable = schema.project;

function trashedProject(reader: Reader, ownerId: string, id: number) {
  return reader
    .select({ id: projectTable.id })
    .from(projectTable)
    .where(
      and(
        eq(projectTable.id, id),
        eq(projectTable.ownerId, ownerId),
        isNotNull(projectTable.deletedAt)
      )
    );
}

async function unpurged(id: number): Promise<Purge> {
  const left = await db.$count(projectTable, eq(projectTable.id, id));

  return { status: left > 0 ? 'kept' : 'gone' };
}

export const projects: Trashable = {
  list: async (ownerId) => {
    const rows = await db
      .select({
        deletedAt: projectTable.deletedAt,
        id: projectTable.id,
        title: projectTable.name,
      })
      .from(projectTable)
      .where(
        and(
          eq(projectTable.ownerId, ownerId),
          isNotNull(projectTable.deletedAt)
        )
      );

    return rows.flatMap(({ deletedAt, id, title }) =>
      deletedAt ? [{ deletedAt, id, title }] : []
    );
  },
  purge: async (ownerId, id) => {
    const chats = await db
      .select({ id: table.id })
      .from(table)
      .where(eq(table.projectId, id))
      .orderBy(desc(table.id));

    for (const chat of chats) {
      const [project] = await trashedProject(db, ownerId, id);

      if (!project || !(await purgeChat(ownerId, chat.id))) {
        return unpurged(id);
      }
    }

    const released = await db.transaction(async (tx) => {
      await lockOwner(tx, ownerId);

      const [project] = await trashedProject(tx, ownerId, id).for('update');

      if (!project) {
        return undefined;
      }

      await changeUserDoc(userDocs.memory, ownerId, (doc) =>
        removeProjectMemories(doc, id)
      );

      const files = await tx
        .select({ uploadId: schema.projectFile.uploadId })
        .from(schema.projectFile)
        .where(eq(schema.projectFile.projectId, id));

      await tx.delete(projectTable).where(eq(projectTable.id, id));

      return files.flatMap(({ uploadId }) => uploadId ?? []);
    });

    if (!released) {
      return unpurged(id);
    }

    await pruneUploads(ownerId, released).catch(report);

    return { chats: chats.map((chat) => chat.id), status: 'purged' };
  },
  restore: restoreProject,
};
