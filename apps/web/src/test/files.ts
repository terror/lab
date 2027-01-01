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

function pdf(objects: string[], encryption = '') {
  const header = '%PDF-1.4\n';

  const bodies = objects.map(
    (object, index) => `${index + 1} 0 obj\n${object}\nendobj\n`
  );

  const offsets = bodies.map(
    (_, index) =>
      header.length +
      bodies.slice(0, index).reduce((total, body) => total + body.length, 0)
  );

  const start = header.length + bodies.join('').length;

  const xref = [
    `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`,
    ...offsets.map(
      (offset) => `${String(offset).padStart(10, '0')} 00000 n \n`
    ),
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R ${encryption}>>\nstartxref\n${start}\n%%EOF`,
  ].join('');

  return new Blob([header, ...bodies, xref], { type: 'application/pdf' });
}

function fontPdf(stream: string, fonts: string[], pages = 1) {
  const kids = Array.from({ length: pages }, () => '3 0 R').join(' ');

  return pdf([
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${kids}] /Count ${pages} >>`,
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    ...fonts,
  ]);
}

export function textPdf(lines: string[], pages?: number) {
  const stream = lines
    .map(
      (line, index) => `BT /F1 12 Tf 20 ${180 - index * 20} Td (${line}) Tj ET`
    )
    .join('\n');

  return fontPdf(
    stream,
    ['<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'],
    pages
  );
}

export function chinesePdf(text: string) {
  const codes = Array.from(text, (character) =>
    character.charCodeAt(0).toString(16).padStart(4, '0')
  ).join('');

  return fontPdf(`BT /F1 12 Tf 20 180 Td <${codes}> Tj ET`, [
    '<< /Type /Font /Subtype /Type0 /BaseFont /Foo /Encoding /UniGB-UCS2-H /DescendantFonts [6 0 R] >>',
    '<< /Type /Font /Subtype /CIDFontType0 /BaseFont /Foo /CIDSystemInfo << /Registry (Adobe) /Ordering (GB1) /Supplement 2 >> /FontDescriptor 7 0 R >>',
    '<< /Type /FontDescriptor /FontName /Foo /Flags 4 /FontBBox [0 0 1000 1000] /ItalicAngle 0 /Ascent 800 /Descent -200 /CapHeight 700 /StemV 80 >>',
  ]);
}

export function lockedPdf() {
  const key = '0'.repeat(64);

  return pdf(
    [
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids [] /Count 0 >>',
      `<< /Filter /Standard /V 1 /R 2 /O <${key}> /U <${key}> /P -4 >>`,
    ],
    '/Encrypt 3 0 R /ID [<00> <00>] '
  );
}

export function scannedPdf(pages: number) {
  const kids = Array.from({ length: pages }, () => '3 0 R').join(' ');

  return pdf([
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${kids}] /Count ${pages} >>`,
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 200] /Contents 4 0 R /Resources << /XObject << /Foo 5 0 R >> >> >>',
    '<< /Length 25 >>\nstream\n100 0 0 200 0 0 cm /Foo Do\nendstream',
    '<< /Type /XObject /Subtype /Image /Width 8 /Height 1 /BitsPerComponent 1 /ColorSpace /DeviceGray /Filter [/ASCIIHexDecode /CCITTFaxDecode] /DecodeParms [null << /K -1 /Columns 8 /Rows 1 >>] /Length 7 >>\nstream\n26A280>\nendstream',
  ]);
}
