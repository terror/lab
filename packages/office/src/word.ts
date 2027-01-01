import { openPackage } from './package';
import { type XmlElement, attribute, child, children, readUnits } from './xml';

const MAX_HEADING = 6;

const blocks = ['p', 'tr'];

const marks = new Map([
  ['br', '\n'],
  ['cr', '\n'],
  ['noBreakHyphen', '-'],
  ['tab', '\t'],
]);

const skipped = new Set([
  'Fallback',
  'del',
  'moveFrom',
  'pPr',
  'rPr',
  'rt',
  'trPr',
]);

type Style = {
  level: number | undefined;
  listed: boolean | undefined;
  parent: string | undefined;
};

function outermost(
  element: XmlElement,
  names: readonly string[]
): XmlElement[] {
  return element.children.flatMap((inner) => {
    if (names.includes(inner.localName)) {
      return [inner];
    }

    return skipped.has(inner.localName) ? [] : outermost(inner, names);
  });
}

function rowText(row: XmlElement) {
  if (child(child(row, 'trPr'), 'del')) {
    return '';
  }

  const cells = outermost(row, ['tc']).map((cell) =>
    outermost(cell, blocks)
      .map(blockText)
      .filter(Boolean)
      .join(' ')
      .replaceAll(/\s*\n\s*/g, ' ')
      .trim()
  );

  return cells.some(Boolean) ? cells.join(' | ') : '';
}

function paragraphText(element: XmlElement): string {
  return element.children
    .map((inner) => {
      if (skipped.has(inner.localName)) {
        return '';
      }

      if (inner.localName === 't') {
        return inner.textContent;
      }

      if (inner.localName === 'txbxContent') {
        return `\n${outermost(inner, blocks).map(blockText).join('\n')}\n`;
      }

      return marks.get(inner.localName) ?? paragraphText(inner);
    })
    .join('');
}

function blockText(element: XmlElement): string {
  return element.localName === 'tr' ? rowText(element) : paragraphText(element);
}

function headingLevel(properties: XmlElement | undefined) {
  const level = attribute(child(properties, 'outlineLvl'), 'val');

  if (level === undefined) {
    return undefined;
  }

  return level === '9' ? 0 : Number(level) + 1;
}

function isListed(properties: XmlElement | undefined) {
  const id = attribute(child(child(properties, 'numPr'), 'numId'), 'val');

  return id === undefined ? undefined : id !== '0';
}

function namedLevel(name = '') {
  const [, level] = /^heading ([1-9])$/i.exec(name) ?? [];

  if (level) {
    return Number(level);
  }

  return name.toLowerCase() === 'title' ? 1 : undefined;
}

function readStyles(root: XmlElement | undefined) {
  return new Map(
    children(root, 'style').map((element): [string, Style] => {
      const name = attribute(child(element, 'name'), 'val');
      const properties = child(element, 'pPr');

      return [
        attribute(element, 'styleId') ?? '',
        {
          level: namedLevel(name) ?? headingLevel(properties),
          listed: isListed(properties),
          parent: attribute(child(element, 'basedOn'), 'val'),
        },
      ];
    })
  );
}

function styleChain(styles: ReadonlyMap<string, Style>, id: string) {
  const chain = new Set<Style>();

  for (
    let style = styles.get(id);
    style && !chain.has(style);
    style = styles.get(style.parent ?? '')
  ) {
    chain.add(style);
  }

  return [...chain];
}

function readBlock(
  element: XmlElement,
  text: string,
  styles: ReadonlyMap<string, Style>
) {
  if (element.localName === 'tr') {
    return { kind: 'row', text };
  }

  const properties = child(element, 'pPr');

  const chain = styleChain(
    styles,
    attribute(child(properties, 'pStyle'), 'val') ?? ''
  );

  const level = [
    headingLevel(properties),
    ...chain.map((style) => style.level),
  ].find((candidate) => candidate !== undefined);

  if (level) {
    const marker = '#'.repeat(Math.min(level, MAX_HEADING));

    return {
      kind: 'text',
      text: `${marker} ${text.trim().replaceAll(/\s*\n\s*/g, ' ')}`,
    };
  }

  const listed = [
    isListed(properties),
    ...chain.map((style) => style.listed),
  ].find((candidate) => candidate !== undefined);

  return listed ? { kind: 'item', text: `- ${text}` } : { kind: 'text', text };
}

export async function readWord(file: Pick<Blob, 'arrayBuffer'>, limit: number) {
  const { document, main, pathOf, read } = await openPackage(file);

  const styles = readStyles(await document(pathOf('styles')));

  let last = 'text';
  let text = '';

  for await (const elements of readUnits(read(main), blocks)) {
    for (const element of elements) {
      const content = blockText(element);

      if (!content.trim()) {
        continue;
      }

      const block = readBlock(element, content, styles);

      const gap = block.kind !== 'text' && block.kind === last ? '\n' : '\n\n';

      text += text ? gap + block.text : block.text;
      last = block.kind;
    }

    if (text.length > limit) {
      return text;
    }
  }

  return text;
}
