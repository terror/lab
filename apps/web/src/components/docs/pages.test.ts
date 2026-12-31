import { expect, test } from 'vitest';

import { docs } from './pages';

test('each page starts with its title from the contents', () => {
  const pages = docs.sections.flatMap((section) => section.pages);

  expect(pages.map(({ source }) => source.split('\n')[0])).toEqual(
    pages.map(({ title }) => `# ${title}`)
  );
});
