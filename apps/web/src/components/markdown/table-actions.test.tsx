import { renderWithQuery, stubPreferences } from '@/test/helpers';
import { expect, test, vi } from 'vitest';

import { Markdown } from './markdown';

test('a table can be copied and downloaded', async () => {
  stubPreferences();

  const copied = vi.spyOn(navigator.clipboard, 'write').mockResolvedValue();
  const saved = vi.spyOn(URL, 'createObjectURL');

  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockReturnValue();

  const { screen } = await renderWithQuery(
    <Markdown streaming={false}>
      {'| foo | bar |\n| --- | --- |\n| "b", z | **qux** |'}
    </Markdown>
  );

  await screen.getByRole('button', { name: 'Copy table' }).click();
  await screen.getByRole('button', { name: 'Download table' }).click();

  const [item] = copied.mock.calls[0]?.[0] ?? [];
  const file = saved.mock.calls[0]?.[0];

  expect([
    await (await item?.getType('text/plain'))?.text(),
    file instanceof Blob && (await file.text()),
  ]).toEqual(['foo\tbar\n"""b"", z"\tqux', 'foo,bar\n"""b"", z",qux']);

  await expect
    .element(screen.getByRole('button', { name: 'Copy table' }))
    .toHaveAttribute('data-copied');
});
