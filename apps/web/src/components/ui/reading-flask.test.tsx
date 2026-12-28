import { reduceMotion } from '@/test/helpers';
import { expect, test } from 'vitest';
import { render } from 'vitest-browser-react';

import { ReadingFlask } from './reading-flask';

test('the flask fills as a file is read and holds still with reduced motion', async () => {
  const screen = await render(<ReadingFlask label='foo' />);

  const state = () => {
    const flask = screen.getByRole('progressbar', { name: 'foo' }).element();

    return [
      flask.getAttribute('aria-valuenow'),
      flask.hasAttribute('data-still'),
      flask.querySelector<SVGGElement>("[data-part='level']")?.style.transform,
    ];
  };

  const unknown = state();

  await screen.rerender(<ReadingFlask label='foo' value={0} />);

  const empty = state();

  await reduceMotion();
  await screen.rerender(<ReadingFlask label='foo' value={1} />);

  expect({ empty, full: state(), unknown }).toEqual({
    empty: ['0', false, 'translateY(27px)'],
    full: ['100', true, 'translateY(5px)'],
    unknown: [null, false, 'translateY(23.5692px)'],
  });
});
