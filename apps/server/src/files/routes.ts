import { schema } from '@lab/db';
import { DOCUMENT_BYTES } from '@lab/protocol/lengths';
import { documentTypes } from '@lab/protocol/schemas';
import { and, eq, exists, or, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { z } from 'zod';

import { requireUser } from '../account/auth';
import { db } from '../core/db';
import { openItem } from '../core/records';
import { found } from '../http/found';
import { rateLimit } from '../http/limits';
import { BODY_BYTES, uuidParam, validator } from '../http/validator';
import { fileHeaders } from './headers';
import { storeUpload } from './storage';

const MAX_THUMBNAIL_BYTES = 1_000_000;

const officeTypes: readonly string[] = [documentTypes.docx, documentTypes.xlsx];

const ZIP_SIGNATURE = 'PK\u0003\u0004';

async function isDocument(file: File) {
  if (file.size > DOCUMENT_BYTES) {
    return false;
  }

  if (officeTypes.includes(file.type)) {
    return (await file.slice(0, 4).text()) === ZIP_SIGNATURE;
  }

  return file.type === documentTypes.pdf;
}

const form = validator(
  'form',
  z.object({
    document: z
      .instanceof(File)
      .refine(isDocument, 'Upload a PDF, Word or Excel file up to 20 MB'),
    thumbnail: z
      .instanceof(File)
      .refine(
        ({ size, type }) => type === 'image/png' && size <= MAX_THUMBNAIL_BYTES,
        'Thumbnails must be PNG images up to 1 MB'
      )
      .optional(),
  }),
  DOCUMENT_BYTES + MAX_THUMBNAIL_BYTES + BODY_BYTES
);

async function bytes(file: File) {
  return new Uint8Array(await file.arrayBuffer());
}

async function readable(id: string, userId: string) {
  const [row] = await db
    .select({
      content: schema.upload.content,
      mimeType: schema.upload.mimeType,
      thumbnail: schema.upload.thumbnail,
    })
    .from(schema.upload)
    .where(
      and(
        eq(schema.upload.id, id),
        or(
          eq(schema.upload.ownerId, userId),
          exists(
            db
              .select({ id: schema.libraryItem.id })
              .from(schema.libraryItem)
              .where(
                and(
                  eq(schema.libraryItem.uploadId, schema.upload.id),
                  openItem(userId)
                )
              )
          ),
          exists(
            db
              .select({ id: schema.user.id })
              .from(schema.user)
              .where(
                and(
                  eq(schema.user.id, schema.upload.ownerId),
                  eq(
                    schema.user.image,
                    sql`'/api/uploads/' || ${schema.upload.id}::text`
                  )
                )
              )
          )
        )
      )
    );

  return row;
}

const uploads = new Hono()
  .use(requireUser)
  .get('/:id', uuidParam, async (c) => {
    const upload = found(
      await readable(c.req.valid('param').id, c.get('user').id),
      'Upload not found'
    );

    return c.body(
      new Uint8Array(upload.content),
      200,
      fileHeaders(upload.mimeType)
    );
  })
  .get('/:id/thumbnail', uuidParam, async (c) => {
    const thumbnail = found(
      (await readable(c.req.valid('param').id, c.get('user').id))?.thumbnail,
      'Thumbnail not found'
    );

    return c.body(new Uint8Array(thumbnail), 200, fileHeaders('image/png'));
  })
  .post('/', rateLimit('uploads'), form, async (c) => {
    const { document, thumbnail } = c.req.valid('form');

    const id = await storeUpload(c.get('user').id, {
      content: await bytes(document),
      mimeType: document.type,
      thumbnail: thumbnail ? await bytes(thumbnail) : null,
    });

    return c.json({ id }, 201);
  });

export default uploads;
