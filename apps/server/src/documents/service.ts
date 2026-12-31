import type { ConversationId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { and, asc, desc, eq, exists, gt, lte, or, sql } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';

import { type Transaction, db, lockOwner } from '../core/db';
import { report } from '../core/report';
import { officeTypes } from '../files/previews';
import { addUpload, pruneUploads } from '../files/storage';
import { found } from '../http/found';
import { flushLibrary } from '../library/items';
import { lineage, openItem, within } from '../transcript/lineage';

const VERSIONS_KEPT = 50;

const table = schema.document;

const item = schema.libraryItem;

const version = schema.documentVersion;

const original = and(
  eq(item.entryId, table.entryId),
  eq(item.position, table.position)
);

const newest = sql`${version.number} = (
  select max(latest.number)
  from ${version} as latest
  where latest.document_id = ${table.id}
)`;

type Edit = { content: Uint8Array; session: string };

export function openDocument(userId: string) {
  return or(
    eq(table.ownerId, userId),
    exists(
      db
        .select({ id: item.id })
        .from(item)
        .where(and(original, openItem(userId)))
    )
  );
}

export async function canOpenDocument(userId: string, id: string) {
  return (
    (await db.$count(table, and(eq(table.id, id), openDocument(userId)))) > 0
  );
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
      original: item.uploadId,
      uploadId: version.uploadId,
      version: version.number,
    })
    .from(table)
    .innerJoin(item, original)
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

export async function createDocument(
  userId: string,
  conversationId: ConversationId,
  { content, session, uploadId }: Edit & { uploadId: string }
) {
  await flushLibrary();

  const [row] = await db
    .select({
      createdAt: item.createdAt,
      entryId: item.entryId,
      mimeType: schema.upload.mimeType,
      name: item.name,
      ownerId: item.ownerId,
      position: item.position,
      uploaderId: schema.upload.ownerId,
      workspaceId: schema.conversation.workspaceId,
    })
    .from(item)
    .innerJoin(schema.upload, eq(schema.upload.id, item.uploadId))
    .innerJoin(
      schema.conversation,
      eq(schema.conversation.id, item.conversationId)
    )
    .where(
      and(
        eq(item.uploadId, uploadId),
        within(await lineage(conversationId), item)
      )
    )
    .orderBy(asc(item.entryId), asc(item.position))
    .limit(1);

  const { createdAt, mimeType, uploaderId, ...file } = found(
    row,
    'File not found'
  );

  if (!officeTypes.includes(mimeType)) {
    throw new HTTPException(400, {
      message: 'Only Word, Excel and PowerPoint files can be edited.',
    });
  }

  return db.transaction(async (tx) => {
    await lockOwner(tx, file.ownerId);

    const [created] = await tx
      .insert(table)
      .values(file)
      .onConflictDoNothing()
      .returning({ id: table.id });

    if (!created) {
      throw stale();
    }

    const first =
      uploaderId === file.ownerId
        ? uploadId
        : await copyUpload(tx, uploadId, file.ownerId, userId);

    const saved = await addUpload(
      tx,
      file.ownerId,
      { content, mimeType },
      userId
    );

    await tx.insert(version).values([
      {
        authorId: uploaderId,
        documentId: created.id,
        number: 1,
        savedAt: createdAt,
        uploadId: first,
      },
      {
        authorId: userId,
        documentId: created.id,
        number: 2,
        session,
        uploadId: saved,
      },
    ]);

    return { id: created.id, uploadId: saved, version: 2 };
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

async function addVersion(tx: Transaction, row: typeof version.$inferInsert) {
  await tx.insert(version).values(row);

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
    result: { uploadId: row.uploadId, version: row.number },
  };
}

export function saveDocument(
  userId: string,
  id: string,
  { base, content, session }: Edit & { base: string }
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

    if (latest.session !== session || latest.authorId !== userId) {
      return addVersion(tx, {
        authorId: userId,
        documentId: id,
        number: latest.number + 1,
        session,
        uploadId,
      });
    }

    await tx
      .update(version)
      .set({ savedAt: new Date(), uploadId })
      .where(
        and(eq(version.documentId, id), eq(version.number, latest.number))
      );

    return {
      released: [base],
      result: { uploadId, version: latest.number },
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
      return { released: [], result: { uploadId, version: latest.number } };
    }

    return addVersion(tx, {
      authorId: userId,
      documentId: id,
      number: latest.number + 1,
      uploadId,
    });
  });
}
