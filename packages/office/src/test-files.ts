import { type Zippable, strToU8, zipSync } from 'fflate';

function zip(files: Record<string, string>) {
  const entries = Object.entries(files).map(
    ([path, text], index): [string, Zippable[string]] => [
      path,
      [strToU8(text), { level: index === 0 ? 0 : 6 }],
    ]
  );

  return new Blob([zipSync(Object.fromEntries(entries))]);
}

function relationships(targets: Record<string, string>) {
  const elements = Object.entries(targets).map(
    ([target, type]) =>
      `<Relationship Id="${target}" Target="${target}" Type="http://foo/${type}"/>`
  );

  return `<Relationships>${elements.join('')}</Relationships>`;
}

export function officeFile(
  main: string,
  parts: Record<string, { type: string; xml: string }> = {}
) {
  return zip({
    '_rels/.rels': relationships({ 'foo/qux.xml': 'officeDocument' }),
    'foo/_rels/qux.xml.rels': relationships(
      Object.fromEntries(
        Object.entries(parts).map(([path, { type }]) => [path, type])
      )
    ),
    'foo/qux.xml': main,
    ...Object.fromEntries(
      Object.entries(parts).map(([path, { xml }]) => [`foo/${path}`, xml])
    ),
  });
}

export function wordFile(
  body: string,
  parts?: Parameters<typeof officeFile>[1]
) {
  return officeFile(
    `<?xml version="1.0"?><w:document xmlns:w="w"><w:body>${body}</w:body></w:document>`,
    parts
  );
}
