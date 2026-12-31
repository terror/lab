import { schema } from '@lab/db';
import {
  and,
  eq,
  inArray,
  isNotNull,
  lt,
  ne,
  notInArray,
  or,
  sql,
} from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';

import { type Reader, type Transaction, db, lockOwner } from '../core/db';
import { policy } from '../core/policy';

const MEGABYTE = 1_000_000;

const table = schema.upload;

const library = schema.libraryItem;

const projectFile = schema.projectFile;

const state = schema.artifactState;

type NewUpload = {
  content: Uint8Array;
  mimeType: string;
  thumbnail?: Uint8Array | null;
};

type UploadHolder = {
  [Name in keyof typeof schema]: (typeof schema)[Name] extends {
    uploadId: unknown;
  }
    ? Name
    : never;
}[keyof typeof schema];

const uploadHolders = {
  documentVersion: schema.documentVersion,
  libraryItem: library,
  projectFile,
} satisfies { [Name in UploadHolder]: (typeof schema)[Name] };

async function usedBytes(reader: Reader, ownerId: string) {
  const [uploads, items, files, values] = await Promise.all([
    reader
      .select({
        bytes:
          sql`coalesce(sum(octet_length(${table.content}) + coalesce(octet_length(${table.thumbnail}), 0)), 0)`.mapWith(
            Number
          ),
      })
      .from(table)
      .where(eq(table.ownerId, ownerId)),
    reader
      .select({
        bytes: sql`coalesce(sum(octet_length(${library.content})), 0)`.mapWith(
          Number
        ),
      })
      .from(library)
      .leftJoin(table, eq(table.id, library.uploadId))
      .where(
        and(
          eq(library.ownerId, ownerId),
          sql`${library.size} is distinct from octet_length(${table.content})`
        )
      ),
    reader
      .select({
        bytes:
          sql`coalesce(sum(octet_length(${projectFile.content})), 0)`.mapWith(
            Number
          ),
      })
      .from(projectFile)
      .where(eq(projectFile.ownerId, ownerId)),
    reader
      .select({
        bytes:
          sql`coalesce(sum(octet_length(${state.key}) + octet_length(${state.value})), 0)`.mapWith(
            Number
          ),
      })
      .from(state)
      .where(eq(state.ownerId, ownerId)),
  ]);

  return (
    (uploads[0]?.bytes ?? 0) +
    (items[0]?.bytes ?? 0) +
    (files[0]?.bytes ?? 0) +
    (values[0]?.bytes ?? 0)
  );
}

function full(limit: number, own: boolean) {
  return new HTTPException(413, {
    message: own
      ? `You’ve used your ${limit} MB of storage. Delete chats with files and empty the Trash to free up space.`
      : 'The person who started this chat has used up their storage. They can delete chats with files and empty the Trash to free up space.',
  });
}

export async function checkStorage(
  ownerId: string,
  adding: number,
  userId = ownerId
) {
  const { storageLimit } = await policy(ownerId);

  if (
    storageLimit !== undefined &&
    adding > 0 &&
    (await usedBytes(db, ownerId)) + adding > storageLimit * MEGABYTE
  ) {
    throw full(storageLimit, userId === ownerId);
  }
}

export async function reserveStorage(
  tx: Transaction,
  ownerId: string,
  adding: number,
  userId = ownerId
) {
  const { storageLimit } = await policy(ownerId, tx);

  if (storageLimit === undefined || adding <= 0) {
    return;
  }

  await lockOwner(tx, ownerId);

  if ((await usedBytes(tx, ownerId)) + adding > storageLimit * MEGABYTE) {
    throw full(storageLimit, userId === ownerId);
  }
}

export async function addUpload(
  tx: Transaction,
  ownerId: string,
  { content, mimeType, thumbnail = null }: NewUpload,
  userId = ownerId
) {
  await reserveStorage(
    tx,
    ownerId,
    content.byteLength + (thumbnail?.byteLength ?? 0),
    userId
  );

  const [created] = await tx
    .insert(table)
    .values({ content, mimeType, ownerId, thumbnail })
    .returning({ id: table.id });

  if (!created) {
    throw new Error('Unable to save the file');
  }

  return created.id;
}

export function storeUpload(ownerId: string, upload: NewUpload) {
  return db.transaction((tx) => addUpload(tx, ownerId, upload));
}

export async function pruneUploads(
  ownerId: string,
  released: readonly string[] = []
) {
  const [owner] = await db
    .select({ image: schema.user.image })
    .from(schema.user)
    .where(eq(schema.user.id, ownerId));

  const picture = owner?.image?.replace(/^\/api\/uploads\//, '');

  await db.delete(table).where(
    and(
      eq(table.ownerId, ownerId),
      or(
        lt(table.createdAt, sql`now() - interval '1 day'`),
        inArray(table.id, [...released])
      ),
      ...Object.values(uploadHolders).map((holder) =>
        notInArray(
          table.id,
          db
            .select({ id: sql`${holder.uploadId}` })
            .from(holder)
            .where(isNotNull(holder.uploadId))
        )
      ),
      picture ? ne(sql`${table.id}::text`, picture) : undefined
    )
  );
}
