import { ATTACHMENT_LIMIT } from '@lab/protocol/lengths';
import {
  MAX_ATTACHMENT_TEXT,
  attachmentTextLimit,
} from '@lab/protocol/schemas';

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
