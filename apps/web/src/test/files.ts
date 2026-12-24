async function deflate(content: Uint8Array<ArrayBuffer>) {
  const stream = new Blob([content])
    .stream()
    .pipeThrough(new CompressionStream('deflate-raw'));

  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function record(length: number, fields: [offset: number, value: number][]) {
  const view = new DataView(new ArrayBuffer(length));

  for (const [offset, value] of fields) {
    view.setUint32(offset, value, true);
  }

  return view;
}

async function zip(files: Record<string, string>) {
  const entries = await Promise.all(
    Object.entries(files).map(async ([path, text], index) => {
      const content = new TextEncoder().encode(text);

      const method = index === 0 ? 0 : 8;

      const data = method === 0 ? content : await deflate(content);

      const header = record(30, [
        [0, 0x04034b50],
        [26, path.length],
      ]);

      return { data, local: new Blob([header, path, data]), method, path };
    })
  );

  const directory = new Blob(
    entries.flatMap(({ data, method, path }, index) => {
      const offset = entries
        .slice(0, index)
        .reduce((total, { local }) => total + local.size, 0);

      const header = record(46, [
        [0, 0x02014b50],
        [10, method],
        [20, data.byteLength],
        [28, path.length],
        [42, offset],
      ]);

      return [header, path];
    })
  );

  const locals = new Blob(entries.map(({ local }) => local));

  const end = record(22, [
    [0, 0x06054b50],
    [10, entries.length],
    [12, directory.size],
    [16, locals.size],
  ]);

  return new Blob([locals, directory, end]);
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
