import type { EntryId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { libraryKinds } from '@lab/protocol/details';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

import { requireUser } from '../account/auth';
import { openApps } from '../artifacts/people';
import { db } from '../core/db';
import { toConversationId } from '../core/ids';
import { contains, isShared, notTrashed } from '../core/records';
import { words } from '../core/text';
import { fileHeaders } from '../files/headers';
import { officeTypes, uploadThumbnail } from '../files/previews';
import { found } from '../http/found';
import { idParam, searchText, validator } from '../http/validator';
import { previewPicture } from '../sandbox/pictures';
import { lineage, openItem, shownIn, within } from '../transcript/lineage';
import { flushLibrary } from './items';
import { extractedName } from './service';

const table = schema.libraryItem;

async function uploadFor(id: number, userId: string) {
  const [row] = await db
    .select({
      content: schema.upload.content,
      mimeType: schema.upload.mimeType,
    })
    .from(table)
    .innerJoin(schema.upload, eq(schema.upload.id, table.uploadId))
    .where(and(eq(table.id, id), openItem(userId)));

  return row;
}

async function thumbnailFor(id: number, userId: string) {
  const [row] = await db
    .select({ uploadId: table.uploadId })
    .from(table)
    .where(and(eq(table.id, id), openItem(userId)));

  return row?.uploadId ? uploadThumbnail(row.uploadId) : undefined;
}

async function imageFor(id: number, userId: string) {
  const [row] = await db
    .select({ content: table.content, mimeType: table.mimeType })
    .from(table)
    .where(and(eq(table.id, id), eq(table.kind, 'image'), openItem(userId)));

  return row;
}

const listing = validator(
  'query',
  z.object({
    cursor: z
      .string()
      .regex(/^\d+\.\d+\.\d+$/)
      .optional(),
    kind: z.enum(libraryKinds).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(60),
    search: searchText.optional(),
  })
);

const appListing = validator(
  'query',
  z.object({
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

function after(cursor: string) {
  const [time = 0, entryId = 0, position = 0] = cursor.split('.').map(Number);

  const date = new Date(time);

  if (Number.isNaN(date.getTime())) {
    throw new HTTPException(400, { message: 'Invalid cursor' });
  }

  const createdAt = date.toISOString();

  return sql`(${table.createdAt}, ${table.entryId}, -${table.position}) < (${createdAt}::timestamp, ${entryId}, ${-position})`;
}

function cursorFor(row: {
  createdAt: Date;
  entryId: EntryId;
  position: number;
}) {
  return `${row.createdAt.getTime()}.${row.entryId}.${row.position}`;
}

type Chat = { id: number; title: string | null };

const library = new Hono()
  .use(requireUser)
  .get('/', listing, async (c) => {
    const user = c.get('user');

    const { cursor, kind, limit, search } = c.req.valid('query');

    await flushLibrary();

    const rows = await db
      .select({
        conversation: {
          id: schema.conversation.id,
          title: schema.conversation.title,
        },
        createdAt: table.createdAt,
        entryId: table.entryId,
        id: table.id,
        kind: table.kind,
        mimeType: table.mimeType,
        name: table.name,
        position: table.position,
        preview: table.preview,
        size: sql<number>`coalesce(octet_length(${schema.upload.content}), ${table.size})::int`,
        thumbnail: sql<boolean>`${schema.upload.thumbnail} is not null or coalesce(${inArray(schema.upload.mimeType, [...officeTypes])}, false)`,
        uploadId: table.uploadId,
        uploadType: schema.upload.mimeType,
      })
      .from(table)
      .innerJoin(
        schema.conversation,
        eq(schema.conversation.id, shownIn(user.id, table))
      )
      .leftJoin(schema.upload, eq(schema.upload.id, table.uploadId))
      .where(
        and(
          eq(table.ownerId, user.id),
          notTrashed,
          kind === undefined ? undefined : eq(table.kind, kind),
          cursor === undefined ? undefined : after(cursor),
          ...(search === undefined ? [] : words(search)).map((word) =>
            contains(table.name, word)
          )
        )
      )
      .orderBy(desc(table.createdAt), desc(table.entryId), asc(table.position))
      .limit(limit + 1);

    const page = rows.slice(0, limit);

    const last = page.at(-1);

    return c.json({
      items: page.map((row) => {
        const conversation: Chat = row.conversation;

        return {
          conversation,
          createdAt: row.createdAt.toISOString(),
          id: row.id,
          kind: row.kind,
          mimeType: row.mimeType,
          name: row.name,
          preview: row.preview,
          size: row.size,
          upload: row.uploadId
            ? {
                id: row.uploadId,
                mimeType: row.uploadType,
                thumbnail: row.thumbnail,
              }
            : null,
        };
      }),
      next: last && rows.length > limit ? cursorFor(last) : null,
    });
  })
  .get('/apps', appListing, async (c) => {
    const { search } = c.req.valid('query');

    return c.json({
      apps: await openApps(
        c.get('user').id,
        search === undefined ? [] : words(search)
      ),
    });
  })
  .get('/:id/original', idParam, async (c) => {
    const upload = found(
      await uploadFor(c.req.valid('param').id, c.get('user').id),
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

    const image = await imageFor(id, user.id);

    if (image) {
      const preview = await previewPicture(image.content, image.mimeType);

      return c.body(
        new Uint8Array(preview.content),
        200,
        fileHeaders(preview.type)
      );
    }

    const thumbnail = found(
      await thumbnailFor(id, user.id),
      'Thumbnail not found'
    );

    return c.body(new Uint8Array(thumbnail), 200, fileHeaders('image/png'));
  })
  .get('/:id', idParam, download, async (c) => {
    const user = c.get('user');

    const { id } = c.req.valid('param');

    const { chat, download: downloading } = c.req.valid('query');

    const confined =
      chat !== undefined && (await isShared(toConversationId(chat)));

    const [row] = await db
      .select({
        content: table.content,
        kind: table.kind,
        mimeType: table.mimeType,
        name: table.name,
      })
      .from(table)
      .where(
        and(
          eq(table.id, id),
          openItem(user.id),
          confined
            ? within(await lineage(toConversationId(chat)), table)
            : undefined
        )
      );

    const item = found(row, 'File not found');

    const original = downloading ? await uploadFor(id, user.id) : undefined;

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
