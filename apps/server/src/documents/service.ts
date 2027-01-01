import type { ConversationId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { and, asc, desc, eq, gt, lte, sql } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';

import { type Transaction, db, lockOwner } from '../core/db';
import { confined } from '../core/records';
import { report } from '../core/report';
import { officeTypes } from '../files/previews';
import { addUpload, pruneUploads } from '../files/storage';
import { found } from '../http/found';
import { flushLibrary } from '../library/items';
import {
  documentItem,
  lineage,
  openDocument,
  within,
} from '../transcript/lineage';

const VERSIONS_KEPT = 50;

const table = schema.document;

const item = schema.libraryItem;

const version = schema.documentVersion;

const newest = sql`${version.number} = (
  select max(latest.number)
  from ${version} as latest
  where latest.document_id = ${table.id}
)`;

const fromChat = {
  createdAt: item.createdAt,
  entryId: item.entryId,
  mimeType: schema.upload.mimeType,
  name: item.name,
  ownerId: item.ownerId,
  position: item.position,
  uploader: { id: schema.user.id, name: schema.user.name },
};

type Edit = { content: Uint8Array; session: string };

export async function canOpenDocument(userId: string, id: string) {
  return (
    (await db.$count(table, and(eq(table.id, id), openDocument(userId)))) > 0
  );
}

export async function isInConfinedChat(id: string) {
  const chat = schema.conversation;

  const rows = await db
    .select({ id: item.id })
    .from(table)
    .innerJoin(item, documentItem)
    .innerJoin(chat, eq(chat.id, item.conversationId))
    .where(and(eq(table.id, id), confined))
    .limit(1);

  return rows.length > 0;
}

function stale() {
  return new HTTPException(409, {
    message:
      'Someone else changed this file. Open it again to see the latest version.',
  });
}

export async function chatDocuments(conversationId: ConversationId) {
  return db
    .select({
      id: table.id,
      name: table.name,
      original: item.uploadId,
      uploadId: version.uploadId,
      version: version.number,
    })
    .from(table)
    .innerJoin(item, documentItem)
    .innerJoin(version, and(eq(version.documentId, table.id), newest))
    .where(within(await lineage(conversationId), item))
    .orderBy(asc(item.entryId), asc(item.position));
}

export async function readDocument(id: string) {
  const versions = await db
    .select({
      author: { id: schema.user.id, name: schema.user.name },
      savedAt: version.savedAt,
      uploadId: version.uploadId,
      version: version.number,
    })
    .from(version)
    .leftJoin(schema.user, eq(schema.user.id, version.authorId))
    .where(eq(version.documentId, id))
    .orderBy(desc(version.number));

  const [row] = await db
    .select({ name: table.name })
    .from(table)
    .where(eq(table.id, id));

  return {
    name: found(row, 'Document not found').name,
    versions: versions.map((saved) => ({
      ...saved,
      savedAt: saved.savedAt.toISOString(),
    })),
  };
}

async function chatFile(conversationId: ConversationId, uploadId: string) {
  await flushLibrary();

  const [row] = await db
    .select(fromChat)
    .from(item)
    .innerJoin(schema.upload, eq(schema.upload.id, item.uploadId))
    .innerJoin(schema.user, eq(schema.user.id, schema.upload.ownerId))
    .where(
      and(
        eq(item.uploadId, uploadId),
        within(await lineage(conversationId), item)
      )
    )
    .orderBy(asc(item.entryId), asc(item.position))
    .limit(1);

  return found(row, 'File not found');
}

export async function readChatDocument(
  conversationId: ConversationId,
  uploadId: string
) {
  const { createdAt, entryId, mimeType, name, position, uploader } =
    await chatFile(conversationId, uploadId);

  const [row] = await db
    .select({ id: table.id })
    .from(table)
    .where(and(eq(table.entryId, entryId), eq(table.position, position)));

  if (row) {
    return { id: row.id, mimeType, ...(await readDocument(row.id)) };
  }

  return {
    id: null,
    mimeType,
    name,
    versions: [
      {
        author: uploader,
        savedAt: createdAt.toISOString(),
        uploadId,
        version: 1,
      },
    ],
  };
}

export async function createDocument(
  userId: string,
  conversationId: ConversationId,
  { content, session, uploadId }: Edit & { uploadId: string }
) {
  const { createdAt, mimeType, uploader, ...document } = await chatFile(
    conversationId,
    uploadId
  );

  if (!officeTypes.includes(mimeType)) {
    throw new HTTPException(400, {
      message: 'Only Word, Excel and PowerPoint files can be edited.',
    });
  }

  return db.transaction(async (tx) => {
    await lockOwner(tx, document.ownerId);

    const [attached] = await tx
      .select({ id: item.id })
      .from(item)
      .where(
        and(
          eq(item.entryId, document.entryId),
          eq(item.position, document.position)
        )
      )
      .for('share');

    found(attached, 'File not found');

    const [created] = await tx
      .insert(table)
      .values(document)
      .onConflictDoNothing()
      .returning({ id: table.id });

    if (!created) {
      throw stale();
    }

    const first =
      uploader.id === document.ownerId
        ? uploadId
        : await copyUpload(tx, uploadId, document.ownerId, userId);

    const saved = await addUpload(
      tx,
      document.ownerId,
      { content, mimeType },
      userId
    );

    const savedAt = new Date();

    await tx.insert(version).values([
      {
        authorId: uploader.id,
        documentId: created.id,
        number: 1,
        savedAt: createdAt,
        uploadId: first,
      },
      {
        authorId: userId,
        documentId: created.id,
        number: 2,
        savedAt,
        session,
        uploadId: saved,
      },
    ]);

    return {
      id: created.id,
      savedAt: savedAt.toISOString(),
      uploadId: saved,
      version: 2,
    };
  });
}

async function copyUpload(
  tx: Transaction,
  id: string,
  ownerId: string,
  userId: string
) {
  const [upload] = await tx
    .select({
      content: schema.upload.content,
      mimeType: schema.upload.mimeType,
      thumbnail: schema.upload.thumbnail,
    })
    .from(schema.upload)
    .where(eq(schema.upload.id, id));

  return addUpload(tx, ownerId, found(upload, 'File not found'), userId);
}

async function changing<T>(
  id: string,
  change: (
    tx: Transaction,
    ownerId: string,
    latest: typeof version.$inferSelect
  ) => Promise<{ released: string[]; result: T }>
) {
  const [row] = await db
    .select({ ownerId: table.ownerId })
    .from(table)
    .where(eq(table.id, id));

  const { ownerId } = found(row, 'Document not found');

  const { released, result } = await db.transaction(async (tx) => {
    await lockOwner(tx, ownerId);

    const [latest] = await tx
      .select()
      .from(version)
      .where(eq(version.documentId, id))
      .orderBy(desc(version.number))
      .limit(1);

    return change(tx, ownerId, found(latest, 'Document not found'));
  });

  if (released.length > 0) {
    await pruneUploads(ownerId, released).catch(report);
  }

  return result;
}

async function addVersion(
  tx: Transaction,
  row: Omit<typeof version.$inferInsert, 'savedAt'>
) {
  const savedAt = new Date();

  await tx.insert(version).values({ ...row, savedAt });

  const dropped = await tx
    .delete(version)
    .where(
      and(
        eq(version.documentId, row.documentId),
        gt(version.number, 1),
        lte(version.number, row.number - VERSIONS_KEPT)
      )
    )
    .returning({ uploadId: version.uploadId });

  return {
    released: dropped.map(({ uploadId }) => uploadId),
    result: {
      savedAt: savedAt.toISOString(),
      uploadId: row.uploadId,
      version: row.number,
    },
  };
}

export function saveDocument(
  userId: string,
  id: string,
  {
    apart = false,
    base,
    content,
    session,
  }: Edit & { apart?: boolean; base: string }
) {
  return changing(id, async (tx, ownerId, latest) => {
    if (latest.uploadId !== base) {
      throw stale();
    }

    const [upload] = await tx
      .select({ mimeType: schema.upload.mimeType })
      .from(schema.upload)
      .where(eq(schema.upload.id, base));

    const { mimeType } = found(upload, 'Document not found');

    const uploadId = await addUpload(
      tx,
      ownerId,
      { content, mimeType },
      userId
    );

    if (apart || latest.session !== session || latest.authorId !== userId) {
      return addVersion(tx, {
        authorId: userId,
        documentId: id,
        number: latest.number + 1,
        session,
        uploadId,
      });
    }

    const savedAt = new Date();

    await tx
      .update(version)
      .set({ savedAt, uploadId })
      .where(
        and(eq(version.documentId, id), eq(version.number, latest.number))
      );

    return {
      released: [base],
      result: {
        savedAt: savedAt.toISOString(),
        uploadId,
        version: latest.number,
      },
    };
  });
}

export function restoreDocument(userId: string, id: string, number: number) {
  return changing(id, async (tx, _, latest) => {
    const [restored] = await tx
      .select({ uploadId: version.uploadId })
      .from(version)
      .where(and(eq(version.documentId, id), eq(version.number, number)));

    const { uploadId } = found(restored, 'Version not found');

    if (uploadId === latest.uploadId) {
      return {
        released: [],
        result: {
          savedAt: latest.savedAt.toISOString(),
          uploadId,
          version: latest.number,
        },
      };
    }

    return addVersion(tx, {
      authorId: userId,
      documentId: id,
      number: latest.number + 1,
      uploadId,
    });
  });
}
