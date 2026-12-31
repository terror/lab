import { libraryKinds } from '@lab/protocol/details';
import { Hono } from 'hono';
import { z } from 'zod';

import { requireMember } from '../account/members';
import { fileHeaders } from '../files/headers';
import { previewPicture } from '../files/pictures';
import { extractedName } from '../files/previews';
import { found } from '../http/found';
import { idParam, searchText, validator } from '../http/validator';
import {
  itemImage,
  itemThumbnail,
  itemUpload,
  listLibrary,
  readItem,
} from './service';

const listing = validator(
  'query',
  z.object({
    cursor: z
      .string()
      .regex(/^\d{1,14}\.\d+\.\d+$/, 'Invalid cursor')
      .optional(),
    kind: z.enum(libraryKinds).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(60),
    search: searchText.optional(),
  })
);

const download = validator(
  'query',
  z.object({
    chat: z.coerce.number().int().positive().optional(),
    download: z.literal('1').optional(),
  })
);

const library = new Hono()
  .use(requireMember)
  .get('/', listing, async (c) =>
    c.json(await listLibrary(c.get('user').id, c.req.valid('query')))
  )
  .get('/:id/original', idParam, async (c) => {
    const upload = found(
      await itemUpload(c.req.valid('param').id, c.get('user').id),
      'File not found'
    );

    return c.body(
      new Uint8Array(upload.content),
      200,
      fileHeaders(upload.mimeType)
    );
  })
  .get('/:id/thumbnail', idParam, async (c) => {
    const user = c.get('user');

    const { id } = c.req.valid('param');

    const image = await itemImage(id, user.id);

    if (image) {
      const preview = await previewPicture(image.content, image.mimeType);

      return c.body(
        new Uint8Array(preview.content),
        200,
        fileHeaders(preview.type)
      );
    }

    const thumbnail = found(
      await itemThumbnail(id, user.id),
      'Thumbnail not found'
    );

    return c.body(new Uint8Array(thumbnail), 200, fileHeaders('image/png'));
  })
  .get('/:id', idParam, download, async (c) => {
    const user = c.get('user');

    const { id } = c.req.valid('param');

    const { chat, download: downloading } = c.req.valid('query');

    const item = found(await readItem(id, user.id, chat), 'File not found');

    const original = downloading ? await itemUpload(id, user.id) : undefined;

    const disposition = downloading ? 'attachment' : 'inline';

    const type =
      original?.mimeType ??
      (item.kind === 'file' ? 'text/plain; charset=utf-8' : item.mimeType);

    const filename = original ? item.name : extractedName(item.name);

    return c.body(new Uint8Array(original?.content ?? item.content), 200, {
      ...fileHeaders(type),
      'content-disposition': `${disposition}; filename*=UTF-8''${encodeURIComponent(filename)}`,
    });
  });

export default library;
