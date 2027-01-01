import {
  checkText,
  hasPassword,
  type TextLimit,
  tooLarge,
  tooManyPages,
  unreadablePdf,
  wordlessPdf,
} from '@lab/protocol/attachments';
import { DOCUMENT_BYTES } from '@lab/protocol/lengths';
import type { AttachedFile } from '@lab/protocol/schemas';
import { requireNativeModule } from 'expo';
import { File } from 'expo-file-system';

import { call, client } from './client';
import { readPhoto } from './photos';

type Read = {
  images: string[];
  pages: number;
  text: string;
  thumbnail?: string;
};

const reader = requireNativeModule<{
  read: (uri: string, limit: number, room: number) => Promise<Read>;
}>('PdfReader');

const MAX_PAGE_NAME = 180;

async function readPages(name: string, { images, pages }: Read, room: number) {
  if (pages > room) {
    throw new Error(tooManyPages(name, pages));
  }

  if (images.length === 0 || images.length < pages) {
    throw new Error(wordlessPdf(name));
  }

  const title = name.replace(/\.pdf$/i, '').slice(0, MAX_PAGE_NAME);

  return Promise.all(
    images.map((uri, index) => readPhoto(`${title} page ${index + 1}`, uri))
  );
}

async function upload(document: File, thumbnail: string | undefined) {
  const { id } = await call(
    client().uploads.$post({
      form: {
        document: document as unknown as globalThis.File,
        ...(thumbnail !== undefined && {
          thumbnail: new File(thumbnail) as unknown as globalThis.File,
        }),
      },
    })
  );

  return id;
}

export async function readPdf(
  name: string,
  file: File,
  limit: TextLimit,
  room: number
): Promise<AttachedFile[]> {
  if (file.size > DOCUMENT_BYTES) {
    throw new Error(tooLarge(name));
  }

  const read = await reader
    .read(file.uri, limit.chars, room)
    .catch((error: { code?: string }) => {
      throw new Error(
        error.code === 'ERR_LOCKED' ? hasPassword(name) : unreadablePdf(name),
        { cause: error }
      );
    });

  try {
    if (!read.text) {
      return await readPages(name, read, room);
    }

    checkText(name, read.text, limit);

    const uploadId = await upload(file, read.thumbnail);

    return [{ name, text: read.text, type: 'file', uploadId }];
  } finally {
    for (const uri of [...read.images, read.thumbnail]) {
      if (uri !== undefined) {
        new File(uri).delete();
      }
    }
  }
}
