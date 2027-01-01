import { renderWithQuery, stubPreferences } from '@/test/helpers';
import { expect, test, vi } from 'vitest';

import { Markdown } from './markdown';

test('code downloads once, from a link that is on the page', async () => {
  stubPreferences();

  const links: [string, boolean][] = [];

  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement
  ) {
    links.push([this.download, this.isConnected]);
  });

  const saved = vi.spyOn(URL, 'createObjectURL');

  const { screen } = await renderWithQuery(
    <Markdown streaming={false}>
      {'```python\nfoo\n```\n\n```c++\nbar\n```'}
    </Markdown>
  );

  const buttons = screen.getByRole('button', { name: 'Download code' });

  await buttons.first().click();
  await buttons.last().click();

  expect(links).toEqual([
    ['code.py', true],
    ['code.txt', true],
  ]);

  expect(
    await Promise.all(
      saved.mock.calls.map(([file]) =>
        new Response(file instanceof Blob ? file : null).text()
      )
    )
  ).toEqual(['foo\n', 'bar\n']);
});
