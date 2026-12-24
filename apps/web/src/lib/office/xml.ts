const BATCH_LENGTH = 262_144;

const MAX_TAG_LENGTH = 20_000_000;

const sections = [
  ['<!--', '-->'],
  ['<![CDATA[', ']]>'],
  ['<?', '?>'],
] as const;

export function parseXml(text: string) {
  if (text.includes('<!DOCTYPE')) {
    throw new Error('Unable to read XML with a document type');
  }

  const document = new DOMParser().parseFromString(text, 'text/xml');

  if (document.getElementsByTagName('parsererror').length > 0) {
    throw new Error('Unable to read XML');
  }

  return document.documentElement;
}

export function children(element: Element | undefined, name: string) {
  return [...(element?.children ?? [])].filter(
    ({ localName }) => localName === name
  );
}

export function child(element: Element | undefined, name: string) {
  return children(element, name)[0];
}

export function attribute(element: Element | undefined, name: string) {
  return [...(element?.attributes ?? [])].find(
    ({ localName }) => localName === name
  )?.value;
}

function tagEnd(text: string, start: number) {
  const boundary = /["'>]/g;

  boundary.lastIndex = start;

  for (let match = boundary.exec(text); match; match = boundary.exec(text)) {
    const [mark] = match;

    if (mark === '>') {
      return boundary.lastIndex;
    }

    const close = text.indexOf(mark, boundary.lastIndex);

    if (close === -1) {
      return -1;
    }

    boundary.lastIndex = close + 1;
  }

  return -1;
}

function markupEnd(text: string, start: number) {
  const section = sections.find(([opening]) => text.startsWith(opening, start));

  if (!section) {
    return tagEnd(text, start);
  }

  const [opening, closing] = section;

  const end = text.indexOf(closing, start + opening.length);

  return end === -1 ? -1 : end + closing.length;
}

function pause() {
  const { port1, port2 } = new MessageChannel();

  return new Promise<void>((resolve) => {
    port1.addEventListener(
      'message',
      () => {
        port1.close();
        resolve();
      },
      { once: true }
    );

    port1.start();
    port2.postMessage(undefined);
  });
}

function unitSplitter(names: readonly string[]) {
  let depth = 0;
  let done = '';
  let partial = '';
  let rest = '';
  let root = { close: '', open: '' };
  let unit = '';

  const push = (chunk: string) => {
    const text = rest + chunk;

    let position = 0;
    let start = 0;

    for (
      let open = text.indexOf('<');
      open !== -1;
      open = text.indexOf('<', position)
    ) {
      const end = markupEnd(text, open);

      if (end === -1) {
        break;
      }

      position = end;

      const tag = text.slice(open, end);

      const [, slash, qualified = ''] = /^<(\/?)([\w.:-]+)/.exec(tag) ?? [];

      if (!qualified) {
        continue;
      }

      if (!root.open) {
        root = { close: `</${qualified}>`, open: tag };
        continue;
      }

      const name = qualified.slice(qualified.indexOf(':') + 1);

      if (depth === 0) {
        if (slash || !names.includes(name)) {
          continue;
        }

        start = open;
        unit = name;
      } else if (name !== unit) {
        continue;
      }

      if (!tag.endsWith('/>')) {
        depth += slash ? -1 : 1;
      }

      if (depth === 0) {
        done += partial + text.slice(start, end);
        partial = '';
      }
    }

    const open = text.indexOf('<', position);
    const scanned = open === -1 ? text.length : open;

    rest = text.slice(scanned);

    if (rest.length > MAX_TAG_LENGTH) {
      throw new Error('Unable to read XML with a tag this long');
    }

    if (depth > 0) {
      partial += text.slice(start, scanned);
    }
  };

  const take = () => {
    const taken = done;

    done = '';

    return taken ? [...parseXml(root.open + taken + root.close).children] : [];
  };

  return { push, take };
}

export async function* readUnits(
  chunks: AsyncIterable<string>,
  names: readonly string[]
) {
  const { push, take } = unitSplitter(names);

  let waiting = 0;

  for await (const chunk of chunks) {
    push(chunk);

    waiting += chunk.length;

    if (waiting >= BATCH_LENGTH) {
      waiting = 0;

      yield take();

      await pause();
    }
  }

  yield take();
}
