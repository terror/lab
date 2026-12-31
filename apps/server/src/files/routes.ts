import { DOCUMENT_BYTES } from '@lab/protocol/lengths';
import { documentTypes } from '@lab/protocol/schemas';
import { Hono } from 'hono';
import { z } from 'zod';

import type { User } from '../account/auth';
import { requireMember } from '../account/members';
import { found } from '../http/found';
import { rateLimit } from '../http/limits';
import { BODY_BYTES, megabytes, uuidParam, validator } from '../http/validator';
import { fileHeaders } from './headers';
import { isZip, officeTypes, uploadPage, uploadThumbnail } from './previews';
import {
  readSharedPicture,
  readUpload,
  readUploadPart,
  readableId,
  uploadSize,
} from './service';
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
        `Upload a PDF, Word, Excel or PowerPoint file up to ${megabytes(DOCUMENT_BYTES)}`
      ),
    thumbnail: z
      .instanceof(File)
      .refine(
        ({ size, type }) => type === 'image/png' && size <= MAX_THUMBNAIL_BYTES,
        `Thumbnails must be PNG images up to ${megabytes(MAX_THUMBNAIL_BYTES)}`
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

export const profilePictures = new Hono<{ Variables: { user?: User } }>().get(
  '/:id',
  async (c, next) => {
    await next();

    const user = c.get('user');

    const { data: id } = z.uuid().safeParse(c.req.param('id'));

    if (c.res.status !== 403 || !user?.emailVerified || !id) {
      return;
    }

    const picture = await readSharedPicture(id, user.id);

    if (picture) {
      c.res = undefined;

      c.res = c.body(
        new Uint8Array(picture.content),
        200,
        fileHeaders(picture.mimeType)
      );
    }
  }
);

const uploads = new Hono()
  .use(requireMember)
  .get('/:id', uuidParam, async (c) => {
    const { id } = c.req.valid('param');

    const userId = c.get('user').id;

    const requested = requestedBytes(c.req.header('range'));

    if (!requested) {
      const { content, mimeType } = await readUpload(id, userId);

      return c.body(new Uint8Array(content), 200, {
        ...fileHeaders(mimeType),
        'accept-ranges': 'bytes',
      });
    }

    const { mimeType, size } = await uploadSize(id, userId);

    const range = byteRange(requested, size);

    if (range.start > range.end) {
      return c.body(null, 416, { 'content-range': `bytes */${size}` });
    }

    const part = await readUploadPart(id, userId, range);

    return c.body(new Uint8Array(part), 206, {
      ...fileHeaders(mimeType),
      'accept-ranges': 'bytes',
      'content-range': `bytes ${range.start}-${range.end}/${size}`,
    });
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
