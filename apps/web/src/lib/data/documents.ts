import { documentTypes } from '@lab/protocol/schemas';

export type DocumentKind = keyof typeof documentTypes;

const kinds = Object.keys(documentTypes) as DocumentKind[];

export function documentKindOf(name: string) {
  return kinds.find((kind) => name.toLowerCase().endsWith(`.${kind}`));
}

export function documentKindFor(mimeType: string | null | undefined) {
  return kinds.find((kind) => documentTypes[kind] === mimeType);
}
