import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { ConversationId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { type TrashKind, trashKinds, userDocs } from '@lab/harness';
import { and, eq, isNotNull, not, sql } from 'drizzle-orm';

import { db } from '../core/db';
import { harness } from '../core/harness';
import { toConversationId } from '../core/ids';
import { liveChat } from '../core/records';
import { report } from '../core/report';
import { pruneUploads } from '../files/storage';
import { removeProjectMemories } from '../memory/service';
import { restoreProject, trashProject } from '../projects/service';
import { removeChatFolder } from '../sandbox/service';

type Trashed = { deletedAt: Date; id: number; title: string | null };

type Trashable = {
  list: (ownerId: string) => Promise<Trashed[]>;
  purge: (ownerId: string, id: number) => Promise<ConversationId[] | undefined>;
  restore: (ownerId: string, id: number) => Promise<boolean>;
  trash: (ownerId: string, id: number) => Promise<ConversationId[] | undefined>;
};

const table = schema.conversation;

const projectTable = schema.project;

const deletion = schema.conversationDeletion;

const claims = new Set<string>();

const outsideTrashedProject = sql`not exists (select 1 from ${projectTable} where ${projectTable.id} = ${table.projectId} and ${projectTable.deletedAt} is not null)`;

const purged = sql`exists (select 1 from ${deletion} where ${deletion.id} = ${table.id})`;

type Reader = Pick<typeof db, 'select'>;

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
    not(purged)
  );
}

function trashed(ownerId: string, id: ConversationId) {
  return and(eq(table.id, id), inTrash(ownerId));
}

async function purgeChat(ownerId: string, id: ConversationId) {
  const conversation = await harness().conversation(id, BACKGROUND_CONTEXT);

  await conversation?.abort(BACKGROUND_CONTEXT);

  await removeChatFolder(ownerId, id);

  const purge = await db.transaction(async (tx) => {
    const [locked] = await tx
      .select({ id: table.id })
      .from(table)
      .where(and(eq(table.id, id), isNotNull(table.deletedAt)))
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

const conversations: Trashable = {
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

const projects: Trashable = {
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

const trashables: Record<TrashKind, Trashable> = {
  conversation: conversations,
  project: projects,
};

export async function moveToTrash(
  kind: TrashKind,
  ownerId: string,
  id: number,
  { running }: { running?: ConversationId } = {}
) {
  const chats = await trashables[kind].trash(ownerId, id);

  for (const chat of chats ?? []) {
    if (chat !== running) {
      const conversation = await harness().conversation(
        chat,
        BACKGROUND_CONTEXT
      );

      await conversation?.abort(BACKGROUND_CONTEXT);
    }
  }

  return chats;
}

async function claimed<T>(
  kind: TrashKind,
  ownerId: string,
  id: number,
  task: () => Promise<T>
): Promise<T | undefined> {
  const key = `${ownerId}:${kind}:${id}`;

  if (claims.has(key)) {
    return undefined;
  }

  claims.add(key);

  try {
    return await task();
  } finally {
    claims.delete(key);
  }
}

export async function restoreFromTrash(
  kind: TrashKind,
  ownerId: string,
  id: number
) {
  const restored = await claimed(kind, ownerId, id, () =>
    trashables[kind].restore(ownerId, id)
  );

  return restored ?? false;
}

export function purgeFromTrash(kind: TrashKind, ownerId: string, id: number) {
  return claimed(kind, ownerId, id, () => trashables[kind].purge(ownerId, id));
}

export async function listTrash(ownerId: string) {
  const lists = await Promise.all(
    trashKinds.map(async (kind) =>
      (await trashables[kind].list(ownerId)).map((item) => ({ ...item, kind }))
    )
  );

  return lists
    .flat()
    .toSorted((a, b) => b.deletedAt.getTime() - a.deletedAt.getTime())
    .map(({ deletedAt, id, kind, title }) => ({
      deletedAt: deletedAt.toISOString(),
      id,
      kind,
      title,
    }));
}

export async function emptyTrash(ownerId: string) {
  const chats = new Array<ConversationId>();

  for (const { id, kind } of await listTrash(ownerId)) {
    chats.push(...((await purgeFromTrash(kind, ownerId, id)) ?? []));
  }

  return chats;
}
