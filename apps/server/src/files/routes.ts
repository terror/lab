import { schema } from '@lab/db';
import { DOCUMENT_BYTES } from '@lab/protocol/lengths';
import { documentTypes } from '@lab/protocol/schemas';
import { and, eq, exists, or, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { z } from 'zod';

import { requireUser } from '../account/auth';
import { db } from '../core/db';
import { openDocument } from '../documents/service';
import { found } from '../http/found';
import { rateLimit } from '../http/limits';
import { BODY_BYTES, uuidParam, validator } from '../http/validator';
import { openItem } from '../transcript/lineage';
import { fileHeaders } from './headers';
import { isZip, officeTypes, uploadPage, uploadThumbnail } from './previews';
import { storeUpload } from './storage';

const MAX_PAGES = 50;

const MAX_THUMBNAIL_BYTES = 1_000_000;

async function isDocument(file: File) {
  if (file.size > DOCUMENT_BYTES) {
    return false;
  }

  if (officeTypes.includes(file.type)) {
    return isZip(file);
  }

  return file.type === documentTypes.pdf;
}

const form = validator(
  'form',
  z.object({
    document: z
      .instanceof(File)
      .refine(
        isDocument,
        'Upload a PDF, Word, Excel or PowerPoint file up to 20 MB'
      ),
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

const pageParam = validator(
  'param',
  z.object({
    id: z.uuid(),
    page: z.coerce.number().int().min(1).max(MAX_PAGES),
  })
);

async function bytes(file: File) {
  return new Uint8Array(await file.arrayBuffer());
}

function readable(id: string, userId: string) {
  return and(
    eq(schema.upload.id, id),
    or(
      eq(schema.upload.ownerId, userId),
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
              eq(schema.documentVersion.uploadId, schema.upload.id),
              openDocument(userId)
            )
          )
      ),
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
  );
}

function requestedBytes(header: string | undefined) {
  const [, first = '', last = ''] =
    /^bytes=(\d*)-(\d*)$/.exec(header ?? '') ?? [];

  return first || last ? { first, last } : undefined;
}

function byteRange(
  { first, last }: { first: string; last: string },
  size: number
) {
  if (!first) {
    return { end: size - 1, start: Math.max(0, size - Number(last)) };
  }

  return {
    end: last ? Math.min(Number(last), size - 1) : size - 1,
    start: Number(first),
  };
}

async function readableId(id: string, userId: string) {
  const [row] = await db
    .select({ id: schema.upload.id })
    .from(schema.upload)
    .where(readable(id, userId));

  return found(row, 'Upload not found').id;
}

const uploads = new Hono()
  .use(requireUser)
  .get('/:id', uuidParam, async (c) => {
    const { content, mimeType } = schema.upload;

    const allowed = readable(c.req.valid('param').id, c.get('user').id);

    const requested = requestedBytes(c.req.header('range'));

    if (!requested) {
      const [row] = await db
        .select({ content, mimeType })
        .from(schema.upload)
        .where(allowed);

      const upload = found(row, 'Upload not found');

      return c.body(new Uint8Array(upload.content), 200, {
        ...fileHeaders(upload.mimeType),
        'accept-ranges': 'bytes',
      });
    }

    const [row] = await db
      .select({
        mimeType,
        size: sql`octet_length(${content})`.mapWith(Number),
      })
      .from(schema.upload)
      .where(allowed);

    const upload = found(row, 'Upload not found');

    const { end, start } = byteRange(requested, upload.size);

    if (start > end) {
      return c.body(null, 416, { 'content-range': `bytes */${upload.size}` });
    }

    const [part] = await db
      .select({
        content:
          sql`substring(${content} from ${start + 1}::int for ${end - start + 1}::int)`.mapWith(
            content
          ),
      })
      .from(schema.upload)
      .where(allowed);

    return c.body(
      new Uint8Array(found(part, 'Upload not found').content),
      206,
      {
        ...fileHeaders(upload.mimeType),
        'accept-ranges': 'bytes',
        'content-range': `bytes ${start}-${end}/${upload.size}`,
      }
    );
  })
  .get('/:id/thumbnail', uuidParam, async (c) => {
    const id = await readableId(c.req.valid('param').id, c.get('user').id);

    const thumbnail = found(await uploadThumbnail(id), 'Thumbnail not found');

    return c.body(new Uint8Array(thumbnail), 200, fileHeaders('image/png'));
  })
  .get('/:id/pages/:page', pageParam, async (c) => {
    const { id, page } = c.req.valid('param');

    const picture = found(
      await uploadPage(await readableId(id, c.get('user').id), page - 1),
      'Page not found'
    );

    return c.body(new Uint8Array(picture), 200, fileHeaders('image/png'));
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
