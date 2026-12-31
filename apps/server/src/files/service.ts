import { schema } from '@lab/db';
import { and, eq, exists, isNull, ne, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';

import { db } from '../core/db';
import { FIRST_WORKSPACE } from '../core/workspaces';
import { found } from '../http/found';
import { openDocument, openItem } from '../transcript/lineage';

const table = schema.upload;

const MISSING = 'Upload not found';

const isPicture = eq(
  schema.user.image,
  sql`'/api/uploads/' || ${table.id}::text`
);

function readable(id: string, userId: string) {
  return and(
    eq(table.id, id),
    or(
      eq(table.ownerId, userId),
      exists(
        db
          .select({ id: schema.document.id })
          .from(schema.document)
          .innerJoin(
            schema.documentVersion,
            eq(schema.documentVersion.documentId, schema.document.id)
          )
          .where(
            and(
              eq(schema.documentVersion.uploadId, table.id),
              openDocument(userId)
            )
          )
      ),
      exists(
        db
          .select({ id: schema.libraryItem.id })
          .from(schema.libraryItem)
          .where(
            and(eq(schema.libraryItem.uploadId, table.id), openItem(userId))
          )
      ),
      exists(
        db
          .select({ id: schema.user.id })
          .from(schema.user)
          .where(and(eq(schema.user.id, table.ownerId), isPicture))
      )
    )
  );
}

export async function readableId(id: string, userId: string) {
  const [row] = await db
    .select({ id: table.id })
    .from(table)
    .where(readable(id, userId));

  return found(row, MISSING).id;
}

export async function readUpload(id: string, userId: string) {
  const [row] = await db
    .select({ content: table.content, mimeType: table.mimeType })
    .from(table)
    .where(readable(id, userId));

  return found(row, MISSING);
}

export async function uploadSize(id: string, userId: string) {
  const [row] = await db
    .select({
      mimeType: table.mimeType,
      size: sql`octet_length(${table.content})`.mapWith(Number),
    })
    .from(table)
    .where(readable(id, userId));

  return found(row, MISSING);
}

export async function readUploadPart(
  id: string,
  userId: string,
  { end, start }: { end: number; start: number }
) {
  const [row] = await db
    .select({
      content:
        sql`substring(${table.content} from ${start + 1}::int for ${end - start + 1}::int)`.mapWith(
          table.content
        ),
    })
    .from(table)
    .where(readable(id, userId));

  return found(row, MISSING).content;
}

export async function readSharedPicture(id: string, viewerId: string) {
  const [owner, viewer] = [
    alias(schema.workspaceMember, 'owner'),
    alias(schema.workspaceMember, 'viewer'),
  ];

  const [row] = await db
    .select({ content: table.content, mimeType: table.mimeType })
    .from(table)
    .innerJoin(schema.user, eq(schema.user.id, table.ownerId))
    .innerJoin(owner, eq(owner.userId, schema.user.id))
    .innerJoin(viewer, eq(viewer.workspaceId, owner.workspaceId))
    .where(
      and(
        eq(table.id, id),
        isPicture,
        eq(schema.user.emailVerified, true),
        eq(viewer.userId, viewerId),
        ne(viewer.workspaceId, FIRST_WORKSPACE),
        ...[owner, viewer].flatMap(({ removedAt, suspendedAt }) => [
          isNull(removedAt),
          isNull(suspendedAt),
        ])
      )
    )
    .limit(1);

  return row;
}
