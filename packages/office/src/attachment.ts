import {
  checkText,
  hasPassword,
  type TextLimit,
  tooLarge,
} from '@lab/protocol/attachments';
import { DOCUMENT_BYTES } from '@lab/protocol/lengths';
import { documentTypes } from '@lab/protocol/schemas';

const formats = [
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
  {
    app: 'PowerPoint',
    extension: 'pptx',
    oldExtension: 'ppt',
    oldType: 'application/vnd.ms-powerpoint',
  },
] as const;

type Document = Pick<File, 'arrayBuffer' | 'name' | 'size' | 'type'>;

type Format = (typeof formats)[number];

const oldSignature = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];

const encrypted = Array.from('EncryptedPackage', (letter) => [
  letter.codePointAt(0),
  0,
]).flat();

function isFormat(file: Document, extension: string, type: string) {
  return (
    file.type === type || file.name.toLowerCase().endsWith(`.${extension}`)
  );
}

function isNew(file: Document, { extension }: Format) {
  return isFormat(file, extension, documentTypes[extension]);
}

function startsWith(
  bytes: Uint8Array,
  expected: readonly (number | undefined)[],
  start = 0
) {
  return expected.every((byte, index) => bytes[start + index] === byte);
}

function refuseOld({ name }: Document, format: Format, bytes: Uint8Array) {
  if (bytes.some((_, index) => startsWith(bytes, encrypted, index))) {
    throw new Error(hasPassword(name));
  }

  throw new Error(
    `Couldn’t attach ${name} because it’s an old ${format.app} file. Save it as .${format.extension} and try again.`
  );
}

async function readText(
  file: Document,
  { app, extension }: Format,
  limit: TextLimit
) {
  const { UnpackedTooLargeError, readers } = await import('./read');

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

  return text;
}

export async function readOffice(file: Document, limit: TextLimit) {
  const format = formats.find(
    (candidate) =>
      isNew(file, candidate) ||
      isFormat(file, candidate.oldExtension, candidate.oldType)
  );

  if (!format) {
    return undefined;
  }

  if (file.size > DOCUMENT_BYTES) {
    throw new Error(tooLarge(file.name));
  }

  const bytes = new Uint8Array(await file.arrayBuffer());

  if (startsWith(bytes, oldSignature)) {
    refuseOld(file, format, bytes);
  }

  if (!isNew(file, format)) {
    return undefined;
  }

  return {
    text: await readText(file, format, limit),
    type: documentTypes[format.extension],
  };
}
