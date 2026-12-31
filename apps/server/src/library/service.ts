import type { ConversationId, EntryId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { assertNever } from '@lab/protocol/assert';
import type { LibraryEntry } from '@lab/protocol/details';
import { and, asc, desc, eq, getTableName, inArray, sql } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';

import { db } from '../core/db';
import { toConversationId } from '../core/ids';
import { chatOf, contains, isShared, notTrashed } from '../core/records';
import { queryRows } from '../core/rows';
import { words } from '../core/text';
import { officeTypes, uploadThumbnail } from '../files/previews';
import { lineage, openItem, shownIn, within } from '../transcript/lineage';
import { flushLibrary } from './items';

const table = schema.libraryItem;

type LibraryContent =
  | { kind: 'binary'; name: string; size: number }
  | { kind: 'file'; name: string; text: string }
  | { data: string; kind: 'image'; mimeType: string; name: string };

export async function readLibrary(
  conversationId: ConversationId,
  id: number
): Promise<LibraryContent | undefined> {
  const chat = await chatOf(conversationId);

  if (!chat) {
    return undefined;
  }

  const shared = await isShared(chat.id);

  const [item] = await db
    .select({
      content: table.content,
      kind: table.kind,
      mimeType: table.mimeType,
      name: table.name,
      size: table.size,
    })
    .from(table)
    .where(
      and(
        eq(table.id, id),
        eq(table.ownerId, chat.ownerId),
        shared ? within(await lineage(chat.id), table) : undefined
      )
    );

  if (!item) {
    return undefined;
  }

  const bytes = Buffer.from(item.content);

  switch (item.kind) {
    case 'file':
      return bytes.byteLength === 0 && item.size > 0
        ? { kind: 'binary', name: item.name, size: item.size }
        : { kind: 'file', name: item.name, text: bytes.toString('utf8') };
    case 'image':
      return {
        data: bytes.toString('base64'),
        kind: 'image',
        mimeType: item.mimeType,
        name: item.name,
      };
    default:
      return assertNever(item.kind);
  }
}

export async function reserveLibraryId() {
  const [reserved] = await queryRows<{ id: number }>(
    sql`select nextval(pg_get_serial_sequence(${getTableName(table)}, 'id'))::int as id`
  );

  if (!reserved) {
    throw new Error('Unable to save the image');
  }

  return reserved.id;
}

export async function chatImages(
  conversationId: ConversationId,
  limit: number
) {
  return db
    .select({ id: table.id, name: table.name })
    .from(table)
    .where(
      and(within(await lineage(conversationId), table), eq(table.kind, 'image'))
    )
    .orderBy(desc(table.createdAt), desc(table.id))
    .limit(limit);
}

export async function searchLibrary(
  ownerId: string,
  {
    kind,
    limit,
    search,
  }: { kind?: LibraryEntry['kind']; limit: number; search?: string }
): Promise<LibraryEntry[]> {
  const rows = await db
    .select({
      chat: schema.conversation.title,
      createdAt: table.createdAt,
      id: table.id,
      kind: table.kind,
      name: table.name,
      size: table.size,
    })
    .from(table)
    .innerJoin(
      schema.conversation,
      eq(schema.conversation.id, shownIn(ownerId, table))
    )
    .where(
      and(
        eq(table.ownerId, ownerId),
        notTrashed,
        kind === undefined ? undefined : eq(table.kind, kind),
        ...(search === undefined ? [] : words(search)).map((word) =>
          contains(table.name, word)
        )
      )
    )
    .orderBy(desc(table.createdAt), desc(table.id))
    .limit(limit);

  return rows.map((row) => ({
    ...row,
    createdAt: row.createdAt.toISOString(),
  }));
}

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

export async function listLibrary(
  ownerId: string,
  {
    cursor,
    kind,
    limit,
    search,
  }: {
    cursor?: string;
    kind?: LibraryEntry['kind'];
    limit: number;
    search?: string;
  }
) {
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
      eq(schema.conversation.id, shownIn(ownerId, table))
    )
    .leftJoin(schema.upload, eq(schema.upload.id, table.uploadId))
    .where(
      and(
        eq(table.ownerId, ownerId),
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

  return {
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
  };
}

export async function readItem(id: number, userId: string, chat?: number) {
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
        openItem(userId),
        confined
          ? within(await lineage(toConversationId(chat)), table)
          : undefined
      )
    );

  return row;
}

export async function itemUpload(id: number, userId: string) {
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

export async function itemThumbnail(id: number, userId: string) {
  const [row] = await db
    .select({ uploadId: table.uploadId })
    .from(table)
    .where(and(eq(table.id, id), openItem(userId)));

  return row?.uploadId ? uploadThumbnail(row.uploadId) : undefined;
}

export async function itemImage(id: number, userId: string) {
  const [row] = await db
    .select({ content: table.content, mimeType: table.mimeType })
    .from(table)
    .where(and(eq(table.id, id), eq(table.kind, 'image'), openItem(userId)));

  return row;
}
