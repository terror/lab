import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { schema } from '@lab/db';
import { userDocs } from '@lab/harness';
import { and, eq, isNotNull } from 'drizzle-orm';

import { type Reader, db } from '../core/db';
import { harness } from '../core/harness';
import { report } from '../core/report';
import { pruneUploads } from '../files/storage';
import { removeProjectMemories } from '../memory/service';
import { restoreProject, trashProject } from '../projects/service';
import { purgeChat } from './chats';
import type { Trashable } from './trashable';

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

export const projects: Trashable = {
  trash: trashProject,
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
      .orderBy(table.id);

    for (const chat of chats) {
      const [project] = await trashedProject(db, ownerId, id);

      if (!project || !(await purgeChat(ownerId, chat.id))) {
        return undefined;
      }
    }

    const released = await db.transaction(async (tx) => {
      const [project] = await trashedProject(tx, ownerId, id).for('update');

      if (!project) {
        return undefined;
      }

      await harness().commit(
        async (commit) =>
          removeProjectMemories(
            await commit.doc(userDocs.memory, ownerId, null),
            id
          ),
        BACKGROUND_CONTEXT
      );

      const files = await tx
        .select({ uploadId: schema.projectFile.uploadId })
        .from(schema.projectFile)
        .where(eq(schema.projectFile.projectId, id));

      await tx.delete(projectTable).where(eq(projectTable.id, id));

      return files.flatMap(({ uploadId }) => uploadId ?? []);
    });

    if (!released) {
      return undefined;
    }

    await pruneUploads(ownerId, released).catch(report);

    return chats.map((chat) => chat.id);
  },
  restore: restoreProject,
};
