import { attribute, children, parseXml } from './xml';
import { openZip } from './zip';

export async function openPackage(file: Pick<Blob, 'arrayBuffer'>) {
  const read = await openZip(file);

  const document = async (path: string) => {
    const parts = new Array<string>();

    for await (const part of read(path)) {
      parts.push(part);
    }

    return parts.length > 0 ? parseXml(parts.join('')) : undefined;
  };

  const relationships = async (path: string) => {
    const root = await document(
      path.replace(/[^/]*$/, (name) => `_rels/${name}.rels`)
    );

    return children(root, 'Relationship')
      .filter((element) => attribute(element, 'TargetMode') !== 'External')
      .map((element) => ({
        id: attribute(element, 'Id'),
        path: new URL(
          attribute(element, 'Target') ?? '',
          `file:///${path}`
        ).pathname.slice(1),
        type: attribute(element, 'Type')?.split('/').at(-1),
      }));
  };

  const main = (await relationships('')).find(
    ({ type }) => type === 'officeDocument'
  );

  if (!main) {
    throw new Error('Unable to find the main document');
  }

  const related = await relationships(main.path);

  return {
    document,
    main: main.path,
    pathOf: (type: string) =>
      related.find((relationship) => relationship.type === type)?.path ?? '',
    read,
    related,
    relationships,
  };
}
