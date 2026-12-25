import { useUnsent } from '@/lib/storage';
import { assertNever } from '@lab/server/assert';
import {
  ATTACHMENT_LIMIT,
  ATTACHMENT_NAME_LENGTH,
  DOCUMENT_BYTES,
} from '@lab/server/lengths';
import {
  type Attachment,
  attachmentTextLimit,
  documentTypes,
  imageTypes,
} from '@lab/server/schemas';

import {
  type LibraryItem,
  isBinary,
  libraryItemUrl,
  libraryOriginalUrl,
} from './library';
import { uploadDocument } from './uploads';

export type { Attachment };

type ImageType = (typeof imageTypes)[number];

const MAX_DIMENSION = 2000;

const MAX_IMAGE_BYTES = 4_000_000;

const MAX_PAGE_NAME = 180;

const officeFormats = [
  {
    app: 'Word',
    extension: 'docx',
    oldExtension: 'doc',
    oldType: 'application/msword',
  },
  {
    app: 'Excel',
    extension: 'xlsx',
    oldExtension: 'xls',
    oldType: 'application/vnd.ms-excel',
  },
] as const;

type OfficeFormat = (typeof officeFormats)[number];

const oldOfficeSignature = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];

function isPdf(file: File) {
  return file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
}

function isHeic(file: File) {
  return file.type === 'image/heic' || file.type === 'image/heif';
}

export type TextLimit = { chars: number; model: string };

export function textLimit(
  model: { contextWindow: number; name: string } | undefined
): TextLimit {
  return {
    chars: attachmentTextLimit(model?.contextWindow),
    model: model?.name ?? 'this model',
  };
}

function checkText(name: string, text: string, limit: TextLimit) {
  if (text.length > limit.chars) {
    throw new Error(
      `Couldn’t attach ${name} because it has too much text for ${limit.model}. Try a shorter file.`
    );
  }
}

function tooLarge(name: string) {
  return `Couldn’t attach ${name} because it’s too large. Try a smaller file.`;
}

function hasPassword(name: string) {
  return `Couldn’t attach ${name} because it has a password. Remove the password and try again.`;
}

export function tooManyPages(name: string, pages: number) {
  return `Couldn’t attach ${name} because each of its ${pages} scanned pages counts as a file, and you can attach up to ${ATTACHMENT_LIMIT} files. Try fewer pages.`;
}

function readPages(name: string, pages: number, images: Blob[]) {
  if (pages > ATTACHMENT_LIMIT) {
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

async function readPdf(file: File, limit: TextLimit): Promise<Attachment[]> {
  if (file.size > DOCUMENT_BYTES) {
    throw new Error(tooLarge(file.name));
  }

  const { readPdf: parsePdf } = await import('@/lib/pdf');

  const { images, pages, text, thumbnail } = await parsePdf(
    file,
    ATTACHMENT_LIMIT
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
    return readPages(file.name, pages, images);
  }

  checkText(file.name, text, limit);

  const uploadId = await uploadDocument(
    new File([file], file.name, { type: 'application/pdf' }),
    thumbnail
  );

  return [{ name: file.name, text, type: 'file', uploadId }];
}

function isFormat(file: File, extension: string, type: string) {
  return (
    file.type === type || file.name.toLowerCase().endsWith(`.${extension}`)
  );
}

async function isOldOffice(file: File) {
  const start = new Uint8Array(
    await file.slice(0, oldOfficeSignature.length).arrayBuffer()
  );

  return oldOfficeSignature.every((byte, index) => start[index] === byte);
}

async function checkOldOffice(file: File) {
  const format = officeFormats.find(
    ({ extension, oldExtension, oldType }) =>
      isFormat(file, extension, documentTypes[extension]) ||
      isFormat(file, oldExtension, oldType)
  );

  if (!format || !(await isOldOffice(file))) {
    return;
  }

  if (file.size > DOCUMENT_BYTES) {
    throw new Error(tooLarge(file.name));
  }

  const content = new TextDecoder('utf-16le').decode(await file.arrayBuffer());

  if (content.includes('EncryptedPackage')) {
    throw new Error(hasPassword(file.name));
  }

  throw new Error(
    `Couldn’t attach ${file.name} because it’s an old ${format.app} file. Save it as .${format.extension} and try again.`
  );
}

async function readOffice(
  file: File,
  { app, extension }: OfficeFormat,
  limit: TextLimit
): Promise<Attachment> {
  const { UnpackedTooLargeError, readers } = await import('@/lib/office/read');

  const text = await readers[extension](file, limit.chars).catch(
    (error: unknown) => {
      if (error instanceof UnpackedTooLargeError) {
        throw new Error(tooLarge(file.name), { cause: error });
      }

      throw new Error(
        `Couldn’t read ${file.name}. Open it in ${app}, save it as .${extension} and try again.`,
        { cause: error }
      );
    }
  );

  if (!text) {
    throw new Error(
      `Couldn’t read any text in ${file.name}. Try a file with text in it.`
    );
  }

  checkText(file.name, text, limit);

  const uploadId = await uploadDocument(
    new File([file], file.name, { type: documentTypes[extension] })
  );

  return { name: file.name, text, type: 'file', uploadId };
}

function isImageType(type: string): type is ImageType {
  return imageTypes.some((candidate) => candidate === type);
}

function encode(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();

    reader.addEventListener('load', () => {
      const url = typeof reader.result === 'string' ? reader.result : '';

      resolve(url.slice(url.indexOf(',') + 1));
    });

    reader.addEventListener('error', () => reject(reader.error));

    reader.readAsDataURL(blob);
  });
}

async function shrink(file: File) {
  if (file.type === 'image/gif') {
    return file;
  }

  const bitmap = await createImageBitmap(file);

  const scale = Math.min(
    1,
    MAX_DIMENSION / Math.max(bitmap.width, bitmap.height)
  );

  if (scale === 1 && file.size <= MAX_IMAGE_BYTES && isImageType(file.type)) {
    bitmap.close();
    return file;
  }

  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);

  const canvas = new OffscreenCanvas(width, height);

  canvas.getContext('2d')?.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  const blob = await canvas.convertToBlob({
    quality: 0.85,
    type: 'image/webp',
  });

  return blob.size <= MAX_IMAGE_BYTES
    ? blob
    : canvas.convertToBlob({ quality: 0.85, type: 'image/jpeg' });
}

async function readImage(file: File): Promise<Attachment> {
  const blob = await shrink(file).catch(() => undefined);

  if (!blob || !isImageType(blob.type)) {
    throw new Error(
      `Couldn’t convert ${file.name}. Try a PNG or JPEG instead.`
    );
  }

  if (blob.size > MAX_IMAGE_BYTES) {
    throw new Error(
      `Couldn’t attach ${file.name} because it’s too large. Try a smaller image.`
    );
  }

  return {
    data: await encode(blob),
    mimeType: blob.type,
    name: file.name,
    type: 'image',
  };
}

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

  const office = officeFormats.find(({ extension }) =>
    isFormat(file, extension, documentTypes[extension])
  );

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

export function imageSource({
  data,
  mimeType,
}: {
  data: string;
  mimeType: string;
}) {
  return `data:${mimeType};base64,${data}`;
}
