import { openPackage } from '@lab/office/package';

const swapped =
  /(<w:contextualSpacing(?: [^>]*)?\/>)((?:<w:(?:ind|spacing)(?: [^>]*)?\/>)+)/g;

export async function inOrder(file: Blob) {
  const { main, read } = await openPackage(file);

  const parts = await Array.fromAsync(read(main));

  const xml = parts.join('');
  const fixed = xml.replace(swapped, '$2$1');

  if (fixed === xml) {
    return file;
  }

  const { strToU8, unzipSync, zipSync } = await import('fflate');

  const files = unzipSync(new Uint8Array(await file.arrayBuffer()));

  return new Blob([zipSync({ ...files, [main]: strToU8(fixed) })]);
}
