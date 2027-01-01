export type Block =
  | { kind: 'choice'; options: { name: string; source: string }[] }
  | { kind: 'commands'; open: string; source: string }
  | { kind: 'fold'; name: string; source: string }
  | { kind: 'picture'; name: string; source: string }
  | { kind: 'text'; source: string };

const MARK = /^<!-- (.+?) -->$/m;

function cut(source: string, heading: RegExp) {
  const at = source.search(heading);

  return at === -1
    ? ([source, ''] as const)
    : ([source.slice(0, at), source.slice(at)] as const);
}

function text(source: string): Block {
  return { kind: 'text', source };
}

function marked(mark: string, source: string, ended: boolean): Block[] {
  if (mark.startsWith('commands ')) {
    return [{ kind: 'commands', open: mark.slice('commands '.length), source }];
  }

  if (mark === 'choose') {
    const [choices, left] = cut(source, /^## /m);
    const [, ...parts] = choices.split(/^### (.+)$/m);

    const options = parts.flatMap((name, index) =>
      index % 2 === 0 ? [{ name, source: parts[index + 1] ?? '' }] : []
    );

    return [{ kind: 'choice', options }, text(left)];
  }

  if (mark === 'fold') {
    const [, name = '', body = ''] = /^#{2,3} (.+)\n([^]*)/m.exec(source) ?? [];

    const [inside, left] = cut(body, /^#{2,3} /m);

    return [{ kind: 'fold', name, source: inside }, text(left)];
  }

  if (mark.startsWith('picture ')) {
    const name = mark.slice('picture '.length);

    return ended
      ? [{ kind: 'picture', name, source }]
      : [{ kind: 'picture', name, source: '' }, text(source)];
  }

  if (mark === 'end') {
    return [text(source)];
  }

  throw new Error(`The documentation has an unknown mark, ${mark}`);
}

export function blocksOf(page: string) {
  const [first = '', ...parts] = page.split(MARK);

  const blocks = parts.flatMap((mark, index) =>
    index % 2 === 0
      ? marked(mark, parts[index + 1] ?? '', parts[index + 2] === 'end')
      : []
  );

  return [text(first), ...blocks].filter(
    (block) => block.kind !== 'text' || block.source.trim() !== ''
  );
}

export function rowsOf(table: string) {
  return table
    .split('\n')
    .filter((line) => line.startsWith('|'))
    .map((line) =>
      line
        .split('|')
        .slice(1, -1)
        .map((cell) => cell.trim())
    );
}

export function itemsOf(list: string) {
  return list
    .split(/^(?:-|\d+\.) /m)
    .slice(1)
    .map((item) => {
      const line = item.replaceAll(/\s+/g, ' ').trim();
      const [, name = '', rest = ''] = /^\*\*(.+?)\*\*(.*)$/.exec(line) ?? [];

      return { line, name: name.replace(/\.$/, ''), rest: rest.trim() };
    });
}

export function plainOf(source: string) {
  return source.replaceAll(/\[(.+?)\]\([^)]+\)/g, '$1').replaceAll(/[*`]/g, '');
}

export function anchorOf(title: string) {
  return title
    .toLowerCase()
    .replace(/^\d+\. /, '')
    .replaceAll(/[^a-z0-9]+/g, '-')
    .replaceAll(/^-|-$/g, '');
}

export function sectionsOf(page: string) {
  const shown = page.replaceAll(
    /<!-- picture (?:(?!<!--)[^])*<!-- end -->/g,
    ''
  );

  return Array.from(shown.matchAll(/^## (.+)$/gm), ([, title = '']) => ({
    anchor: anchorOf(title),
    title: title.replace(/^\d+\. /, '').replaceAll('`', ''),
  }));
}
