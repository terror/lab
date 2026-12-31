export function decodeText(content: Uint8Array) {
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(content);

    return text.includes('\0') ? undefined : text;
  } catch {
    return undefined;
  }
}

export function words(query: string) {
  const found = query.split(/[^\p{L}\p{N}]+/u).filter(Boolean);

  return found.length > 0 ? found : [query];
}

export function storable(text: string) {
  return text.replaceAll('\0', '');
}

export function plain(text: string) {
  return text
    .replace(/\[([^[\]]+)\]\([^)[]*\)/g, '$1')
    .replace(
      /\*\*|__|`+|^#+\s+|^[ \t]*(?:[-*+]|\d+\.)\s+(?:\[[ xX]\]\s+)?/gm,
      ''
    );
}
