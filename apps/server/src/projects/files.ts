import type { ConversationId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { and, asc, eq, exists, isNull, sql } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';

import { db } from '../core/db';
import { report } from '../core/report';
import { pruneUploads, reserveStorage } from '../files/storage';
import { PROJECT_FILE_LIMIT } from '../lengths';
import { projectOf } from './service';

const table = schema.projectFile;

const fields = {
  id: table.id,
  name: table.name,
  size: sql`octet_length(${table.content})`.mapWith(Number),
  uploadId: table.uploadId,
};

function live(ownerId: string, projectId: number) {
  return and(
    eq(schema.project.id, projectId),
    eq(schema.project.ownerId, ownerId),
    isNull(schema.project.deletedAt)
  );
}

export async function listFiles(projectId: number) {
  return db
    .select(fields)
    .from(table)
    .where(eq(table.projectId, projectId))
    .orderBy(asc(sql`lower(${table.name})`), asc(table.id));
}

export async function ownedFiles(ownerId: string, projectId: number) {
  const [project] = await db
    .select({ id: schema.project.id })
    .from(schema.project)
    .where(live(ownerId, projectId));

  return project && listFiles(project.id);
}

export async function addFile(
  ownerId: string,
  projectId: number,
  { name, text, uploadId }: { name: string; text: string; uploadId?: string }
) {
  return db.transaction(async (tx) => {
    const [project] = await tx
      .select({ id: schema.project.id })
      .from(schema.project)
      .where(live(ownerId, projectId))
      .for('update');

    if (!project) {
      return undefined;
    }

    if (
      (await tx.$count(table, eq(table.projectId, projectId))) >=
      PROJECT_FILE_LIMIT
    ) {
      throw new HTTPException(400, {
        message: `A project can have up to ${PROJECT_FILE_LIMIT} files`,
      });
    }

    const [upload] =
      uploadId === undefined
        ? []
        : await tx
            .select({ id: schema.upload.id })
            .from(schema.upload)
            .where(
              and(
                eq(schema.upload.id, uploadId),
                eq(schema.upload.ownerId, ownerId)
              )
            );

    if (uploadId !== undefined && !upload) {
      throw new HTTPException(400, { message: 'Upload not found' });
    }

    await reserveStorage(tx, ownerId, Buffer.byteLength(text));

    const [file] = await tx
      .insert(table)
      .values({ content: text, name, ownerId, projectId, uploadId })
      .returning(fields);

    return file;
  });
}

export async function removeFile(
  ownerId: string,
  projectId: number,
  id: number
) {
  const [removed] = await db
    .delete(table)
    .where(
      and(
        eq(table.id, id),
        eq(table.projectId, projectId),
        exists(
          db
            .select({ id: schema.project.id })
            .from(schema.project)
            .where(live(ownerId, projectId))
        )
      )
    )
    .returning({ uploadId: table.uploadId });

  if (removed?.uploadId) {
    await pruneUploads(ownerId, [removed.uploadId]).catch(report);
  }

  return removed !== undefined;
}

export async function readFile(conversationId: ConversationId, id: number) {
  const project = await projectOf(conversationId);

  if (!project) {
    return undefined;
  }

  const [file] = await db
    .select({ name: table.name, text: table.content })
    .from(table)
    .where(and(eq(table.id, id), eq(table.projectId, project.id)));

  return file;
}
