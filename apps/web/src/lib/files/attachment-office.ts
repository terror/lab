import { uploadDocument } from '@/lib/data/uploads';
import {
  checkText,
  hasPassword,
  type TextLimit,
  tooLarge,
} from '@lab/protocol/attachments';
import { DOCUMENT_BYTES } from '@lab/protocol/lengths';
import { type AttachedFile, documentTypes } from '@lab/protocol/schemas';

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
  {
    app: 'PowerPoint',
    extension: 'pptx',
    oldExtension: 'ppt',
    oldType: 'application/vnd.ms-powerpoint',
  },
] as const;

type OfficeFormat = (typeof officeFormats)[number];

const oldOfficeSignature = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];

function isFormat(file: File, extension: string, type: string) {
  return (
    file.type === type || file.name.toLowerCase().endsWith(`.${extension}`)
  );
}

export function officeFormat(file: File) {
  return officeFormats.find(({ extension }) =>
    isFormat(file, extension, documentTypes[extension])
  );
}

async function isOldOffice(file: File) {
  const start = new Uint8Array(
    await file.slice(0, oldOfficeSignature.length).arrayBuffer()
  );

  return oldOfficeSignature.every((byte, index) => start[index] === byte);
}

export async function checkOldOffice(file: File) {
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

export async function readOffice(
  file: File,
  { app, extension }: OfficeFormat,
  limit: TextLimit
): Promise<AttachedFile> {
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
