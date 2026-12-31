import { uploadDocument } from '@/lib/data/uploads';
import { ATTACHMENT_LIMIT, DOCUMENT_BYTES } from '@lab/protocol/lengths';
import type { AttachedFile } from '@lab/protocol/schemas';

import { readImage } from './attachment-images';
import {
  checkText,
  hasPassword,
  type TextLimit,
  tooLarge,
  tooManyPages,
} from './attachment-limits';
import type { ReadProgress } from './pdf';

const MAX_PAGE_NAME = 180;

export function isPdf(file: File) {
  return file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
}

function readPages(name: string, pages: number, images: Blob[], room: number) {
  if (pages > room) {
    throw new Error(tooManyPages(name, pages));
  }

  if (images.length === 0 || images.length < pages) {
    throw new Error(
      `Couldn’t read any text in ${name}. Try a PDF with selectable text.`
    );
  }

  const title = name.replace(/\.pdf$/i, '').slice(0, MAX_PAGE_NAME);

  return Promise.all(
    images.map((image, index) =>
      readImage(
        new File([image], `${title} page ${index + 1}.jpg`, {
          type: image.type,
        })
      )
    )
  );
}

export async function readPdf(
  file: File,
  limit: TextLimit,
  onProgress?: (progress: ReadProgress) => void,
  room = ATTACHMENT_LIMIT
): Promise<AttachedFile[]> {
  if (file.size > DOCUMENT_BYTES) {
    throw new Error(tooLarge(file.name));
  }

  const { readPdf: parsePdf } = await import('./pdf');

  const { images, pages, text, thumbnail } = await parsePdf(
    file,
    room,
    limit.chars,
    onProgress
  ).catch((error: unknown) => {
    if (error instanceof Error && error.name === 'PasswordException') {
      throw new Error(hasPassword(file.name), { cause: error });
    }

    throw new Error(
      `Couldn’t read ${file.name}. Save a new copy as a PDF and try again.`,
      { cause: error }
    );
  });

  if (!text) {
    return readPages(file.name, pages, images, room);
  }

  checkText(file.name, text, limit);

  const uploadId = await uploadDocument(
    new File([file], file.name, { type: 'application/pdf' }),
    thumbnail
  );

  return [{ name: file.name, text, type: 'file', uploadId }];
}
