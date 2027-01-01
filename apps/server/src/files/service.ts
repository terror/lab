import { schema } from '@lab/db';
import { and, eq, exists, or, sql } from 'drizzle-orm';

import { db } from '../core/db';
import { inLastingChat } from '../core/records';
import { found } from '../http/found';
import { documentItem, openDocument, openItem } from '../transcript/lineage';

const table = schema.upload;

const MISSING = 'Upload not found';

const picture = exists(
  db
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(
      and(
        eq(schema.user.id, table.ownerId),
        eq(schema.user.image, sql`'/api/uploads/' || ${table.id}::text`)
      )
    )
);

export async function isKept(id: string) {
  const item = schema.libraryItem;
  const version = schema.documentVersion;

  const lasting = inLastingChat(item.conversationId);

  return (
    (await db.$count(
      table,
      and(
        eq(table.id, id),
        or(
          picture,
          exists(
            db
              .select({ id: item.id })
              .from(item)
              .where(and(eq(item.uploadId, table.id), lasting))
          ),
          exists(
            db
              .select({ id: schema.document.id })
              .from(version)
              .innerJoin(
                schema.document,
                eq(schema.document.id, version.documentId)
              )
              .innerJoin(item, documentItem)
              .where(and(eq(version.uploadId, table.id), lasting))
          )
        )
      )
    )) > 0
  );
}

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
      picture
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
