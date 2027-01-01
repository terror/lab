import type { Row } from './rows';

const TEXT = '[data-quotable], [data-slot=bubble-content]';

const BLOCK = 'blockquote, div, h1, h2, h3, h4, h5, h6, li, p, pre, td, th';

function escaped(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function spaced(text: string) {
  return escaped(text).replace(/\s+/g, '\\s+');
}

export function textPattern(text: string) {
  return new RegExp(spaced(text.trim()), 'giu');
}

export function foundPattern(query: string, words: readonly string[]) {
  const exact = query.replaceAll('"', '').trim();

  const sources = [
    ...(exact ? [spaced(exact)] : []),
    ...words.map(
      (word) => `(?<![\\p{L}\\p{N}])${escaped(word)}(?![\\p{L}\\p{N}])`
    ),
  ];

  return sources.length > 0 ? new RegExp(sources.join('|'), 'giu') : undefined;
}

function blockOf(node: Node) {
  return node.parentElement?.closest(BLOCK);
}

function textPieces(root: Element) {
  const walker = document.createTreeWalker(
    root,
    NodeFilter.SHOW_TEXT,
    ({ parentElement }) =>
      parentElement?.closest('[aria-hidden=true], button')
        ? NodeFilter.FILTER_REJECT
        : NodeFilter.FILTER_ACCEPT
  );

  const pieces: { node: Node; start: number }[] = [];

  let text = '';

  while (walker.nextNode()) {
    const node = walker.currentNode;

    const last = pieces.at(-1);

    if (last && blockOf(last.node) !== blockOf(node)) {
      text += '\n';
    }

    pieces.push({ node, start: text.length });

    text += node.textContent ?? '';
  }

  return { pieces, text };
}

export function foundRanges(root: Element, pattern: RegExp) {
  const { pieces, text } = textPieces(root);

  return [...text.matchAll(pattern)].flatMap(({ 0: match, index }) => {
    const end = index + match.length;

    const first = pieces.findLast(({ start }) => start <= index);
    const last = pieces.findLast(({ start }) => start < end);

    if (!first || !last) {
      return [];
    }

    const range = new Range();

    range.setStart(first.node, index - first.start);
    range.setEnd(last.node, end - last.start);

    return [range];
  });
}

export function rowElement(root: Element, key: string) {
  return root.querySelector<HTMLElement>(
    `[data-message-id="${CSS.escape(key)}"]`
  );
}

export function entryRanges(
  element: HTMLElement,
  row: Row,
  entryId: number,
  pattern: RegExp
) {
  const round =
    row.kind === 'assistant'
      ? row.rounds?.find((each) => each.entryId === entryId)
      : undefined;

  return [...element.querySelectorAll<HTMLElement>(TEXT)]
    .filter(({ dataset }) => {
      const part = Number(dataset.part);

      return !round || (part >= round.at && part < round.at + round.parts);
    })
    .flatMap((block) => foundRanges(block, pattern));
}

const marks = ['found', 'found-current'] as const;

export function markRanges(
  name: 'quoted' | (typeof marks)[number],
  ranges: Range[]
) {
  if ('highlights' in CSS) {
    CSS.highlights.set(name, new Highlight(...ranges));
  }
}

export function clearMarks() {
  if ('highlights' in CSS) {
    for (const name of marks) {
      CSS.highlights.delete(name);
    }
  }
}
