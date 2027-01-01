import { DOCUMENT_BYTES } from '@lab/protocol/lengths';
import { Hono } from 'hono';
import { defineMiddleware } from 'hono/handler';
import { z } from 'zod';

import { type User, requireUser } from '../account/auth';
import { chatParam, chatTakes } from '../chats/chat-param';
import { isZip } from '../files/previews';
import { commands } from '../http/command';
import { found } from '../http/found';
import { rateLimit } from '../http/limits';
import { table } from '../http/table';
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

const restoring = validator(
  'json',
  z.object({
    version: positiveId.describe(
      'Number of the version, from `lab documents versions`'
    ),
  })
);

const documentParam = validator(
  'param',
  z.object({
    id: z.uuid().describe('Code of the document, from `lab documents`'),
  })
);

const documentList = commands(
  'See the documents edited in a chat',
  z.object({
    documents: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        original: z.string().nullable(),
        uploadId: z.string(),
        version: z.number(),
      })
    ),
  }),
  {
    about: 'See the documents edited in a chat',
    name: 'document_list',
    show: ({ documents: rows }) =>
      table(
        ['Document', 'Name', 'Version'],
        rows.map(({ id, name, version }) => [id, name, String(version)]),
        'No documents were edited in this chat'
      ),
    takes: chatTakes,
  }
);

const savedVersion = z.object({
  savedAt: z.string(),
  uploadId: z.string(),
  version: z.number(),
});

const versionList = commands(
  'See earlier versions of a document',
  z.object({
    name: z.string(),
    versions: z.array(
      savedVersion.extend({
        author: z.object({ id: z.string(), name: z.string() }).nullable(),
      })
    ),
  }),
  {
    about: 'See earlier versions of a document',
    name: 'document_versions',
    show: ({ versions }) =>
      table(
        ['Version', 'Saved', 'By'],
        versions.map(({ author, savedAt, version }) => [
          String(version),
          `${savedAt.slice(0, 16).replace('T', ' ')} UTC`,
          author?.name ?? '',
        ]),
        'No versions yet'
      ),
    takes: { id: 'document' },
  }
);

const versionRestoring = commands(
  'Go back to an earlier version of a document',
  savedVersion,
  {
    about: 'Go back to an earlier version of a document',
    name: 'document_go_back',
    show: ({ version }) => `Brought it back as version ${version}`,
    takes: { id: 'document', version: 'version' },
  }
);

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
  .use(requireUser)
  .get('/', documentList, chatParam, readableChat, async (c) =>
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
  .use(requireUser)
  .get('/:id', versionList, documentParam, openable, async (c) =>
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
    versionRestoring,
    rateLimit('documents'),
    documentParam,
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
