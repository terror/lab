import { DOCUMENT_BYTES } from '@lab/protocol/lengths';
import { Hono } from 'hono';
import { defineMiddleware } from 'hono/handler';
import { z } from 'zod';

import type { User } from '../account/auth';
import { requireMember } from '../account/members';
import { isZip } from '../files/previews';
import { found } from '../http/found';
import { rateLimit } from '../http/limits';
import {
  BODY_BYTES,
  idParam,
  megabytes,
  positiveId,
  uuidParam,
  validator,
} from '../http/validator';
import { readableChat } from '../transcript/gates';
import {
  canOpenDocument,
  chatDocuments,
  createDocument,
  readChatDocument,
  readDocument,
  restoreDocument,
  saveDocument,
} from './service';

const edit = {
  content: z
    .instanceof(File)
    .refine(
      async (file) => file.size <= DOCUMENT_BYTES && (await isZip(file)),
      `Save a Word, Excel or PowerPoint file up to ${megabytes(DOCUMENT_BYTES)}`
    ),
  session: z.uuid(),
};

const creating = validator(
  'form',
  z.object({ ...edit, uploadId: z.uuid() }),
  DOCUMENT_BYTES + BODY_BYTES
);

const saving = validator(
  'form',
  z.object({
    ...edit,
    apart: z
      .literal('true')
      .optional()
      .transform((value) => value !== undefined),
    base: z.uuid(),
  }),
  DOCUMENT_BYTES + BODY_BYTES
);

const fileParam = validator(
  'param',
  z.object({ id: positiveId, uploadId: z.uuid() })
);

const restoring = validator('json', z.object({ version: positiveId }));

const openable = defineMiddleware<{ Variables: { user: User } }>(
  async (c, next) => {
    found(
      await canOpenDocument(c.get('user').id, c.req.param('id') ?? ''),
      'Document not found'
    );

    await next();
  }
);

async function edited<T extends { content: File }>({ content, ...rest }: T) {
  return { ...rest, content: new Uint8Array(await content.arrayBuffer()) };
}

export const chatDocumentRoutes = new Hono()
  .use(requireMember)
  .get('/', idParam, readableChat, async (c) =>
    c.json({ documents: await chatDocuments(c.var.conversation.id) })
  )
  .get('/:uploadId', fileParam, readableChat, async (c) =>
    c.json(
      await readChatDocument(
        c.var.conversation.id,
        c.req.valid('param').uploadId
      )
    )
  )
  .post(
    '/',
    rateLimit('documents'),
    idParam,
    readableChat,
    creating,
    async (c) =>
      c.json(
        await createDocument(
          c.get('user').id,
          c.var.conversation.id,
          await edited(c.req.valid('form'))
        ),
        201
      )
  );

const documents = new Hono()
  .use(requireMember)
  .get('/:id', uuidParam, openable, async (c) =>
    c.json(await readDocument(c.req.valid('param').id))
  )
  .put('/:id', rateLimit('documents'), uuidParam, openable, saving, async (c) =>
    c.json(
      await saveDocument(
        c.get('user').id,
        c.req.valid('param').id,
        await edited(c.req.valid('form'))
      )
    )
  )
  .post(
    '/:id/restore',
    rateLimit('documents'),
    uuidParam,
    openable,
    restoring,
    async (c) =>
      c.json(
        await restoreDocument(
          c.get('user').id,
          c.req.valid('param').id,
          c.req.valid('json').version
        )
      )
  );

export default documents;
