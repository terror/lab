import { openPackage } from './package';
import { type XmlElement, attribute, child, children } from './xml';

const repeated = new Set(['dt', 'ftr', 'hdr', 'sldNum']);

function paragraphText(paragraph: XmlElement) {
  return paragraph.children
    .map((inner) =>
      inner.localName === 'br'
        ? '\n'
        : children(inner, 't')
            .map(({ textContent }) => textContent)
            .join('')
    )
    .join('');
}

function bodyText(body: XmlElement | undefined, separator: string) {
  return children(body, 'p').map(paragraphText).filter(Boolean).join(separator);
}

function rowText(row: XmlElement) {
  const cells = children(row, 'tc').map((cell) =>
    bodyText(child(cell, 'txBody'), ' ').replaceAll(/\s*\n\s*/g, ' ')
  );

  return cells.some(Boolean) ? cells.join(' | ') : '';
}

function isRepeated(shape: XmlElement) {
  const properties = child(child(shape, 'nvSpPr'), 'nvPr');

  return repeated.has(attribute(child(properties, 'ph'), 'type') ?? '');
}

function shapeText(element: XmlElement): string {
  switch (element.localName) {
    case 'Fallback':
      return '';
    case 'sp':
      return isRepeated(element)
        ? ''
        : bodyText(child(element, 'txBody'), '\n');
    case 'tr':
      return rowText(element);
    default:
      return element.children.map(shapeText).filter(Boolean).join('\n');
  }
}

function slideText(slide: XmlElement | undefined) {
  const shapes = child(child(slide, 'cSld'), 'spTree');

  return shapes ? shapeText(shapes) : '';
}

function diagramText(diagram: XmlElement | undefined) {
  return children(child(diagram, 'ptLst'), 'pt')
    .map((point) => bodyText(child(point, 't'), '\n'))
    .filter(Boolean)
    .join('\n');
}

function relationshipId(element: XmlElement) {
  return element.attributes.find(
    ({ localName, name }) => localName === 'id' && name !== 'id'
  )?.value;
}

export async function readPowerPoint(
  file: Pick<Blob, 'arrayBuffer'>,
  limit: number
) {
  const { document, main, related, relationships } = await openPackage(file);

  const presentation = await document(main);

  const slides = children(child(presentation, 'sldIdLst'), 'sldId');

  let filled = false;
  let text = '';

  for (const [index, entry] of slides.entries()) {
    const id = relationshipId(entry);

    const path = related.find((relationship) => relationship.id === id)?.path;

    const slide = await document(path ?? '');

    if (['0', 'false'].includes(attribute(slide, 'show') ?? '')) {
      continue;
    }

    const attached = await relationships(path ?? '');

    const diagrams = await Promise.all(
      attached
        .filter(({ type }) => type === 'diagramData')
        .map(async (diagram) => diagramText(await document(diagram.path)))
    );

    const notesPath = attached.find(({ type }) => type === 'notesSlide')?.path;

    const notes = slideText(await document(notesPath ?? ''));

    const parts = [
      slideText(slide),
      ...diagrams,
      notes && `Notes: ${notes}`,
    ].filter(Boolean);

    filled ||= parts.length > 0;
    text += `${text ? '\n\n' : ''}${[`# Slide ${index + 1}`, ...parts].join('\n')}`;

    if (text.length > limit) {
      return text;
    }
  }

  return filled ? text : '';
}
