import { assertNever } from '@lab/protocol/assert';

import { openPackage } from './package';
import { type XmlElement, attribute, child, children, readUnits } from './xml';

const DAY_SECONDS = 86_400;

const DAYS_TO_YEAR_10000 = 2_958_466;

const SIGNIFICANT_DIGITS = 15;

type Kind = 'date' | 'datetime' | 'duration' | 'number' | 'time';

const builtInKinds: readonly [first: number, last: number, kind: Kind][] = [
  [14, 17, 'date'],
  [18, 21, 'time'],
  [22, 22, 'datetime'],
  [27, 31, 'date'],
  [32, 33, 'time'],
  [34, 35, 'datetime'],
  [36, 36, 'date'],
  [45, 45, 'time'],
  [46, 46, 'duration'],
  [47, 47, 'time'],
  [50, 54, 'date'],
  [55, 56, 'datetime'],
  [57, 58, 'date'],
];

type Book = { date1904: boolean; kinds: Kind[]; strings: string[] };

function formatKind(code: string): Kind {
  const [shown = ''] = code.replaceAll(/"[^"]*"|\\.|[_*]./g, '').split(';');

  if (/\[(h+|m+|s+)\]/i.test(shown)) {
    return 'duration';
  }

  const parts = shown.replaceAll(/\[[^\]]*\]|am\/pm|a\/p/gi, '').toLowerCase();

  const clock = /[hs]/.test(parts);

  if (/[dy]/.test(parts)) {
    return clock ? 'datetime' : 'date';
  }

  if (clock) {
    return 'time';
  }

  return parts.includes('m') ? 'date' : 'number';
}

function readKinds(styles: XmlElement | undefined) {
  const custom = new Map(
    children(child(styles, 'numFmts'), 'numFmt').map((format) => [
      Number(attribute(format, 'numFmtId')),
      formatKind(attribute(format, 'formatCode') ?? ''),
    ])
  );

  return children(child(styles, 'cellXfs'), 'xf').map((format): Kind => {
    const id = Number(attribute(format, 'numFmtId'));

    const [, , builtIn = 'number'] =
      builtInKinds.find(([first, last]) => id >= first && id <= last) ?? [];

    return custom.get(id) ?? builtIn;
  });
}

function richText(element: XmlElement | undefined) {
  return [
    ...children(element, 't'),
    ...children(element, 'r').flatMap((run) => children(run, 't')),
  ]
    .map(({ textContent }) => textContent)
    .join('')
    .replaceAll('_x000D_', '');
}

async function readStrings(chunks: AsyncIterable<string>) {
  const strings = new Array<string>();

  for await (const items of readUnits(chunks, ['si'])) {
    for (const item of items) {
      strings.push(richText(item));
    }
  }

  return strings;
}

function isoDate(day: number, date1904: boolean) {
  if (day === 60 && !date1904) {
    return '1900-02-29';
  }

  const epoch = date1904
    ? Date.UTC(1904, 0, 1)
    : Date.UTC(1899, 11, day < 60 ? 31 : 30);

  return new Date(epoch + day * DAY_SECONDS * 1000).toISOString().slice(0, 10);
}

function numberText(value: string, kind: Kind, date1904: boolean) {
  const serial = Number(value);

  if (Number.isNaN(serial)) {
    return value;
  }

  const plain = String(Number(serial.toPrecision(SIGNIFICANT_DIGITS)));

  if (serial < 0 || serial >= DAYS_TO_YEAR_10000) {
    return plain;
  }

  const seconds = Math.round(serial * DAY_SECONDS);
  const day = Math.floor(seconds / DAY_SECONDS);

  const clock = new Date((seconds % DAY_SECONDS) * 1000)
    .toISOString()
    .slice(11, 19);

  switch (kind) {
    case 'date':
      return isoDate(day, date1904);
    case 'datetime':
      return day === 0 && !date1904
        ? clock
        : `${isoDate(day, date1904)}T${clock}`;
    case 'duration': {
      const hours = String(Math.floor(seconds / 3600)).padStart(2, '0');

      return `${hours}${clock.slice(2)}`;
    }
    case 'number':
      return plain;
    case 'time':
      return clock;
    default:
      return assertNever(kind);
  }
}

function cellText(cell: XmlElement, { date1904, kinds, strings }: Book) {
  const type = attribute(cell, 't') ?? 'n';

  if (type === 'inlineStr') {
    return richText(child(cell, 'is'));
  }

  const value = child(cell, 'v')?.textContent ?? '';

  if (!value) {
    const formula = child(cell, 'f')?.textContent;

    return formula && type !== 'str' ? `=${formula}` : '';
  }

  if (type === 's') {
    return strings[Number(value)] ?? '';
  }

  if (type === 'b') {
    return value === '1' ? 'TRUE' : 'FALSE';
  }

  if (type === 'n') {
    const kind = kinds[Number(attribute(cell, 's') ?? 0)] ?? 'number';

    return numberText(value, kind, date1904);
  }

  return value.replaceAll('_x000D_', '');
}

function columnIndex(cell: XmlElement) {
  const [, letters] = /^([A-Z]{1,3})\d/.exec(attribute(cell, 'r') ?? '') ?? [];

  if (!letters) {
    return undefined;
  }

  return (
    Array.from(letters).reduce(
      (total, letter) => total * 26 + letter.charCodeAt(0) - 64,
      0
    ) - 1
  );
}

function quoted(value: string) {
  return /[",\n\r]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
}

function rowText(row: XmlElement, book: Book) {
  const values = new Map<number, string>();

  let column = -1;

  for (const cell of children(row, 'c')) {
    column = columnIndex(cell) ?? column + 1;

    const value = cellText(cell, book);

    if (value) {
      values.set(column, value);
    }
  }

  return Array.from(
    { length: Math.max(-1, ...values.keys()) + 1 },
    (_, index) => quoted(values.get(index) ?? '')
  ).join(',');
}

export async function readExcel(
  file: Pick<Blob, 'arrayBuffer'>,
  limit: number
) {
  const { document, main, pathOf, read, related } = await openPackage(file);

  const workbook = await document(main);

  const sheets = children(child(workbook, 'sheets'), 'sheet').filter(
    (sheet) => (attribute(sheet, 'state') ?? 'visible') === 'visible'
  );

  const date1904 = attribute(child(workbook, 'workbookPr'), 'date1904') ?? '0';

  const book = {
    date1904: ['1', 'true'].includes(date1904),
    kinds: readKinds(await document(pathOf('styles'))),
    strings: await readStrings(read(pathOf('sharedStrings'))),
  };

  let filled = 0;
  let text = '';

  for (const sheet of sheets) {
    const id = attribute(sheet, 'id');

    const path = related.find((relationship) => relationship.id === id)?.path;

    text += `${text ? '\n\n' : ''}# ${attribute(sheet, 'name')}`;

    for await (const rows of readUnits(read(path ?? ''), ['row'])) {
      const lines = rows.map((row) => rowText(row, book)).filter(Boolean);

      filled += lines.length;
      text += lines.map((line) => `\n${line}`).join('');

      if (text.length > limit) {
        return text;
      }
    }
  }

  return filled > 0 ? text : '';
}
