import { parseChanges } from '@lab/protocol/changelog';
import { parseDocs } from '@lab/protocol/docs';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

function read(directory: string) {
  const root = fileURLToPath(
    new URL(`../../../../${directory}`, import.meta.url)
  );

  return Object.fromEntries(
    readdirSync(root, { encoding: 'utf8', recursive: true })
      .filter((path) => path.endsWith('.md'))
      .map((path) => [path, readFileSync(join(root, path), 'utf8')])
  );
}

export function readChangelog() {
  return parseChanges(read('changelog'));
}

export function readDocs() {
  return parseDocs(read('docs')).sections.flatMap(({ pages }) =>
    pages.map((page) => ({
      ...page,
      source: page.source.replaceAll(/<!-- .+? -->\n+/g, ''),
    }))
  );
}
