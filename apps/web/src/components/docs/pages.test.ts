import { expect, test } from 'vitest';

import { anchorOf } from './blocks';
import { docs } from './pages';

test('each page starts with its title from the contents', () => {
  const pages = docs.sections.flatMap((section) => section.pages);

  expect(pages.map(({ source }) => source.split('\n')[0])).toEqual(
    pages.map(({ title }) => `# ${title}`)
  );
});

test('links to a part of a page lead to one that exists', () => {
  const pages = docs.sections.flatMap((section) => section.pages);

  const parts = new Set(
    pages.flatMap(({ path, source }) =>
      Array.from(
        source.matchAll(/^#{2,3} (.+)$/gm),
        ([, title = '']) => `/docs/${path}#${anchorOf(title)}`
      )
    )
  );

  expect(
    pages.flatMap(({ path, source }) =>
      Array.from(source.matchAll(/\]\(((?:\/docs\/[^)#]+)?)(#[^)]+)\)/g))
        .map(([, page, part]) => `${page || `/docs/${path}`}${part}`)
        .filter((link) => !parts.has(link))
    )
  ).toEqual([]);
});
