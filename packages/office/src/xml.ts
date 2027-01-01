import { SaxesParser } from 'saxes';

const BATCH_LENGTH = 262_144;

export type XmlElement = {
  attributes: { localName: string; name: string; value: string }[];
  children: XmlElement[];
  localName: string;
  textContent: string;
};

function local(name: string) {
  return name.slice(name.indexOf(':') + 1);
}

function treeParser(isRoot: (name: string, depth: number) => boolean) {
  const open = new Array<XmlElement>();
  const parser = new SaxesParser({ position: false, xmlns: false });

  let depth = 0;
  let done = new Array<XmlElement>();

  const add = (text: string) => {
    const element = open.at(-1);

    if (element) {
      element.textContent += text;
    }
  };

  parser.on('cdata', add);
  parser.on('text', add);

  parser.on('doctype', () => {
    throw new Error('Unable to read XML with a document type');
  });

  parser.on('error', (error) => {
    throw error;
  });

  parser.on('opentag', ({ attributes, name }) => {
    const parent = open.at(-1);
    const localName = local(name);

    if (parent || isRoot(localName, depth)) {
      const element = {
        attributes: Object.entries(attributes).map(([key, value]) => ({
          localName: local(key),
          name: key,
          value,
        })),
        children: [],
        localName,
        textContent: '',
      };

      parent?.children.push(element);
      open.push(element);
    }

    depth += 1;
  });

  parser.on('closetag', () => {
    const element = open.pop();

    depth -= 1;

    if (!element) {
      return;
    }

    if (open.length > 0) {
      add(element.textContent);
    } else {
      done.push(element);
    }
  });

  const take = () => {
    const taken = done;

    done = [];

    return taken;
  };

  return { parser, take };
}

export function parseXml(text: string) {
  const { parser, take } = treeParser((_, depth) => depth === 0);

  parser.write(text).close();

  return take()[0];
}

export function children(element: XmlElement | undefined, name: string) {
  return (element?.children ?? []).filter(
    ({ localName }) => localName === name
  );
}

export function child(element: XmlElement | undefined, name: string) {
  return children(element, name)[0];
}

export function attribute(element: XmlElement | undefined, name: string) {
  return element?.attributes.find(({ localName }) => localName === name)?.value;
}

function pause() {
  if (typeof MessageChannel === 'undefined') {
    return new Promise<void>((resolve) => {
      setTimeout(resolve);
    });
  }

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

export async function* readUnits(
  chunks: AsyncIterable<string>,
  names: readonly string[]
) {
  const { parser, take } = treeParser(
    (name, depth) => depth > 0 && names.includes(name)
  );

  let waiting = 0;

  for await (const chunk of chunks) {
    parser.write(chunk);

    waiting += chunk.length;

    if (waiting >= BATCH_LENGTH) {
      waiting = 0;

      yield take();

      await pause();
    }
  }

  yield take();
}
