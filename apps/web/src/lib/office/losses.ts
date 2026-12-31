import { openPackage } from './package';

const structures = {
  'a field, such as a page number': /<w:(fldSimple|instrText)[\s/>]/g,
  'a form control': /<w:sdt[\s/>]/g,
  'a tracked move': /<w:move(From|To)[\s/>]/g,
  'embedded content': /<w:(altChunk|object)[\s/>]/g,
};

async function count(file: Blob) {
  const { main, read } = await openPackage(file);

  const parts = await Array.fromAsync(read(main));

  const xml = parts.join('');

  return Object.entries(structures).map(
    ([name, pattern]) => [name, xml.match(pattern)?.length ?? 0] as const
  );
}

export async function losses(before: Blob, after: Blob) {
  const [old, kept] = await Promise.all([count(before), count(after)]);

  const left = new Map(kept);

  return old.flatMap(([name, total]) =>
    (left.get(name) ?? 0) < total ? [name] : []
  );
}
