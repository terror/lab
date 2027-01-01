import { schema } from '@lab/db';
import type { SavedFile } from '@lab/protocol/details';
import { documentTypes } from '@lab/protocol/schemas';
import { and, eq } from 'drizzle-orm';
import { posix } from 'node:path';

import { db } from '../core/db';
import { inLastingChat } from '../core/records';
import { extractedName } from '../files/previews';
import { storeUpload } from '../files/storage';
import {
  type Where,
  computerFor,
  resolvePath,
  shownPath,
} from './chat-computer';
import { MAX_SAVE_BYTES, changingFile, readFile } from './files';

const mimeTypes: Record<string, string> = {
  csv: 'text/csv',
  docx: documentTypes.docx,
  gif: 'image/gif',
  html: 'text/html',
  jpeg: 'image/jpeg',
  jpg: 'image/jpeg',
  json: 'application/json',
  m4a: 'audio/mp4',
  md: 'text/markdown',
  mov: 'video/quicktime',
  mp3: 'audio/mpeg',
  mp4: 'video/mp4',
  ogg: 'audio/ogg',
  pdf: documentTypes.pdf,
  png: 'image/png',
  pptx: documentTypes.pptx,
  svg: 'image/svg+xml',
  txt: 'text/plain',
  wav: 'audio/wav',
  webm: 'video/webm',
  webp: 'image/webp',
  xlsx: documentTypes.xlsx,
  zip: 'application/zip',
};

function mimeType(name: string) {
  return mimeTypes[name.split('.').at(-1)?.toLowerCase() ?? ''];
}

async function libraryFile(ownerId: string, id: number) {
  const [row] = await db
    .select({
      content: schema.libraryItem.content,
      name: schema.libraryItem.name,
      original: schema.upload.content,
    })
    .from(schema.libraryItem)
    .leftJoin(schema.upload, eq(schema.upload.id, schema.libraryItem.uploadId))
    .where(
      and(
        eq(schema.libraryItem.id, id),
        eq(schema.libraryItem.ownerId, ownerId),
        inLastingChat(schema.libraryItem.conversationId)
      )
    );

  return (
    row && {
      content: row.original ?? row.content,
      name: row.original ? row.name : extractedName(row.name),
    }
  );
}

export async function saveFile(
  where: Where,
  path: string,
  name: string | undefined
): Promise<SavedFile> {
  const computer = await computerFor(where);

  const content = await readFile(computer, path, MAX_SAVE_BYTES);

  if (!content) {
    throw new Error(`No file at ${path}.`);
  }

  if (content.byteLength > MAX_SAVE_BYTES) {
    throw new Error(
      `${path} is over ${MAX_SAVE_BYTES} bytes, too large to save to the library.`
    );
  }

  computer.signal?.throwIfAborted();

  const fileName = name ?? posix.basename(path);

  const type =
    mimeType(fileName) ?? mimeType(path) ?? 'application/octet-stream';

  const uploadId = await storeUpload(computer.ownerId, {
    content,
    mimeType: type,
  });

  return {
    mimeType: type,
    name: fileName,
    size: content.byteLength,
    uploadId,
  };
}

export async function uploadFile(
  where: Where,
  libraryId: number,
  path: string | undefined
) {
  const computer = await computerFor(where);

  const file = await libraryFile(computer.ownerId, libraryId);

  if (!file) {
    throw new Error(`No library file has the id ${libraryId}.`);
  }

  const target = resolvePath(computer, path ?? file.name);

  await changingFile(computer, target, () =>
    computer.provider.write(computer, target, new Uint8Array(file.content))
  );

  return {
    path: shownPath(computer, target),
    size: file.content.byteLength,
  };
}
