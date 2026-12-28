import { useUnsent } from '@/lib/storage';
import { assertNever } from '@lab/protocol/assert';
import { ATTACHMENT_NAME_LENGTH, DOCUMENT_BYTES } from '@lab/protocol/lengths';
import type { Attachment } from '@lab/protocol/schemas';

import { isHeic, isImageType, readImage } from './attachment-images';
import { checkText, type TextLimit, tooLarge } from './attachment-limits';
import { checkOldOffice, officeFormat, readOffice } from './attachment-office';
import { isPdf, readPdf } from './attachment-pdf';
import {
  type LibraryItem,
  isBinary,
  libraryItemUrl,
  libraryOriginalUrl,
} from './library';

export type { Attachment };

function shortenName(file: File) {
  if (file.name.length <= ATTACHMENT_NAME_LENGTH) {
    return file;
  }

  const extension = /\.[a-z\d]{1,10}$/i.exec(file.name)?.[0] ?? '';

  const title = file.name
    .slice(0, ATTACHMENT_NAME_LENGTH - extension.length)
    .replace(/\p{Surrogate}$/u, '');

  return new File([file], `${title}${extension}`, { type: file.type });
}

export async function readAttachment(
  original: File,
  limit: TextLimit
): Promise<Attachment[]> {
  const file = shortenName(original);

  if (isImageType(file.type) || isHeic(file)) {
    return [await readImage(file)];
  }

  if (isPdf(file)) {
    return readPdf(file, limit);
  }

  await checkOldOffice(file);

  const office = officeFormat(file);

  if (office) {
    if (file.size > DOCUMENT_BYTES) {
      throw new Error(tooLarge(file.name));
    }

    return [await readOffice(file, office, limit)];
  }

  if (file.size > limit.chars * 4) {
    throw new Error(
      `Couldn’t attach ${file.name} because it has too much text for ${limit.model}. Try a shorter file.`
    );
  }

  const text = await file.text();

  if (text.includes('\u0000')) {
    throw new Error(
      `Couldn’t read ${file.name} as text. Attach text files, PDFs, Word or Excel files, or images.`
    );
  }

  checkText(file.name, text, limit);

  return [{ name: file.name, text, type: 'file' }];
}

async function fetchItem(url: string, name: string) {
  const response = await fetch(url).catch(() => undefined);

  if (!response?.ok) {
    throw new Error(`Couldn’t load ${name}. Try again.`);
  }

  return response;
}

async function readOriginal(
  { id, name, upload }: LibraryItem,
  limit: TextLimit
) {
  const response = await fetchItem(libraryOriginalUrl(id), name);

  const attachments = await readAttachment(
    new File([await response.blob()], name, {
      type: upload?.mimeType ?? undefined,
    }),
    limit
  );

  return attachments.map((attachment) => ({ ...attachment, libraryId: id }));
}

export async function readLibraryItem(
  item: LibraryItem,
  limit: TextLimit
): Promise<Attachment[]> {
  const response = await fetchItem(libraryItemUrl(item.id), item.name);

  switch (item.kind) {
    case 'file': {
      const text = await response.text();

      if (isBinary(item, text)) {
        return readOriginal(item, limit);
      }

      checkText(item.name, text, limit);

      return [
        {
          libraryId: item.id,
          name: item.name,
          text,
          type: 'file',
          ...(item.upload && { uploadId: item.upload.id }),
        },
      ];
    }
    case 'image': {
      const attachment = await readImage(
        new File([await response.blob()], item.name, { type: item.mimeType })
      );

      return [{ ...attachment, libraryId: item.id }];
    }
    default:
      return assertNever(item.kind);
  }
}

const noAttachments: Attachment[] = [];

export function useUnsentAttachments(composer: number | string) {
  return useUnsent(`attachments:${composer}`, noAttachments);
}
