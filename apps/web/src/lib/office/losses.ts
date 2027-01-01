import type { DocumentKind } from '@/lib/data/documents';
import { openPackage } from '@lab/office/package';

export type OfficeKind = Exclude<DocumentKind, 'pdf'>;

const structures: Record<OfficeKind, Record<string, RegExp>> = {
  docx: {
    'a field, such as a page number': /<w:(fldSimple|instrText)[\s/>]/g,
    'a form control': /<w:sdt[\s/>]/g,
    'a tracked move': /<w:move(From|To)[\s/>]/g,
    'embedded content': /<w:(altChunk|object)[\s/>]/g,
  },
  pptx: {
    'a chart, table or diagram': /<p:graphicFrame[\s/>]/g,
    'a picture, video or sound': /<p:pic[\s/>]/g,
    'a transition': /<p:transition[\s/>]/g,
    'an animation': /<p:timing[\s/>]/g,
    'some text formatting': /<(a:effectLst|a:tabLst|p:custDataLst)[\s/>]/g,
  },
  xlsx: {
    'a chart or picture': /<(\w+:)?drawing[\s/>]/g,
    'a sparkline': /<\w+:sparkline[\s/>]/g,
    'a table': /<(\w+:)?tablePart[\s/>]/g,
    comments: /<(\w+:)?legacyDrawing[\s/>]/g,
    'conditional formatting': /<(\w+:)?conditionalFormatting[\s/>]/g,
    'data validation': /<(\w+:)?dataValidation[\s/>]/g,
  },
};

const pages = { docx: undefined, pptx: 'slide', xlsx: 'worksheet' } as const;

type Counts = Map<string, Map<string, number>>;

const counted = new WeakMap<Blob, Promise<Counts>>();

async function tally(parts: AsyncIterable<string>, kind: OfficeKind) {
  const found = new Map<string, number>();

  let rest = '';

  const add = (xml: string) => {
    for (const [name, pattern] of Object.entries(structures[kind])) {
      const total = xml.match(pattern)?.length ?? 0;

      found.set(name, (found.get(name) ?? 0) + total);
    }
  };

  for await (const part of parts) {
    const xml = rest + part;
    const cut = Math.max(0, xml.lastIndexOf('<'));

    add(xml.slice(0, cut));
    rest = xml.slice(cut);
  }

  add(rest);

  return found;
}

async function readCounts(kind: OfficeKind, file: Blob): Promise<Counts> {
  const { main, read, related } = await openPackage(file);

  const paths =
    kind === 'docx'
      ? [main]
      : related
          .filter(({ type }) => type === pages[kind])
          .map(({ path }) => path);

  const counts: Counts = new Map();

  for (const path of paths) {
    counts.set(path, await tally(read(path), kind));
  }

  return counts;
}

function count(kind: OfficeKind, file: Blob) {
  const counts = counted.get(file) ?? readCounts(kind, file);

  counted.set(file, counts);

  return counts;
}

export async function losses(kind: OfficeKind, before: Blob, after: Blob) {
  const [old, kept] = await Promise.all([
    count(kind, before),
    count(kind, after),
  ]);

  return Object.keys(structures[kind]).filter((name) =>
    old.entries().some(([path, found]) => {
      const left = kept.get(path);

      return left && (left.get(name) ?? 0) < (found.get(name) ?? 0);
    })
  );
}

export async function hasFixedRows(workbook: Blob) {
  const sheets = await count('xlsx', workbook);

  return sheets
    .values()
    .some((found) =>
      ['a sparkline', 'a table'].some((name) => (found.get(name) ?? 0) > 0)
    );
}
