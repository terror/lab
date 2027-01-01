import { ATTACHMENT_LIMIT, ATTACHMENT_NAME_LENGTH } from './lengths';
import { MAX_ATTACHMENT_TEXT, attachmentTextLimit } from './schemas';

export type TextLimit = { chars: number; model: string };

export function textLimit(
  model: { contextWindow: number; name: string } | undefined
): TextLimit {
  return model
    ? { chars: attachmentTextLimit(model.contextWindow), model: model.name }
    : { chars: MAX_ATTACHMENT_TEXT, model: 'this model' };
}

export function tooMuchText(name: string, { model }: TextLimit) {
  return `Couldn’t attach ${name} because it has too much text for ${model}. Try a shorter file.`;
}

export function checkText(name: string, text: string, limit: TextLimit) {
  if (text.length > limit.chars) {
    throw new Error(tooMuchText(name, limit));
  }
}

export function tooLarge(name: string) {
  return `Couldn’t attach ${name} because it’s too large. Try a smaller file.`;
}

export function hasPassword(name: string) {
  return `Couldn’t attach ${name} because it has a password. Remove the password and try again.`;
}

export function tooManyPages(name: string, pages: number) {
  return `Couldn’t attach ${name} because each of its ${pages} scanned pages counts as a file, and you can attach up to ${ATTACHMENT_LIMIT} files. Try fewer pages.`;
}

export const attachmentLimitMessage = `You can attach up to ${ATTACHMENT_LIMIT} files.`;

export function shortName(name: string) {
  if (name.length <= ATTACHMENT_NAME_LENGTH) {
    return name;
  }

  const extension = /\.[a-z\d]{1,10}$/i.exec(name)?.[0] ?? '';

  const title = name
    .slice(0, ATTACHMENT_NAME_LENGTH - extension.length)
    .replace(/\p{Surrogate}$/u, '');

  return `${title}${extension}`;
}

export function unreadableText(name: string) {
  return `Couldn’t read ${name} as text. Attach text files, PDFs, Word, Excel or PowerPoint files, or images.`;
}

export function decodeText(bytes: ArrayBuffer | Uint8Array<ArrayBuffer>) {
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);

    return text.includes('\u0000') ? undefined : text;
  } catch {
    return undefined;
  }
}

export function unreadablePdf(name: string) {
  return `Couldn’t read ${name}. Save a new copy as a PDF and try again.`;
}

export function wordlessPdf(name: string) {
  return `Couldn’t read any text in ${name}. Try a PDF with selectable text.`;
}
