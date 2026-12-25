import '@/index.css';
import { expect, test } from 'vitest';
import { render } from 'vitest-browser-react';

import { Sigil } from './sigil';

test('a sigil fills a mirrored pair at a time', async () => {
  const screen = await render(
    <>
      <Sigil data-testid='foo' filled={2} kind='app' seed='app:1:bar' />
      <Sigil data-testid='bar' kind='connector' seed='connector:1' size='md' />
    </>
  );

  const read = (id: string) => {
    const svg = screen.getByTestId(id).element();

    return {
      cells: [...svg.querySelectorAll('rect')]
        .map((cell) => cell.getAttribute('opacity'))
        .join(''),
      width: svg.getBoundingClientRect().width,
    };
  };

  expect({ bar: read('bar'), foo: read('foo') }).toEqual({
    bar: { cells: '111111111111111', width: 20 },
    foo: { cells: '1110000000000', width: 16 },
  });
});
