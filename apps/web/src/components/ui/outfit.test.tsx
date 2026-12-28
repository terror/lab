import '@/index.css';
import { expect, test } from 'vitest';
import { render } from 'vitest-browser-react';

import { LiveMark } from './live-mark';
import type { Look } from './outfit';

const look: Look = {
  name: 'foo',
  pieces: [
    { motion: 'spin', part: 'coral', rows: ['r'], x: 0, y: 0 },
    { part: 'coral', react: 'show', rows: ['r'], x: 2, y: 0 },
  ],
};

test('an outfit speeds up with its pace and shows what it was hiding', async () => {
  const screen = await render(<LiveMark outfit={look} />);

  const seen = () => {
    const root = screen.container.querySelector('[data-outfit]');
    const hidden = root?.querySelector('[data-react=show]');

    return {
      opacity: hidden && getComputedStyle(hidden).opacity,
      rates: root
        ?.getAnimations({ subtree: true })
        .filter((animation) => animation instanceof CSSAnimation)
        .map(({ playbackRate }) => playbackRate),
    };
  };

  expect(seen()).toEqual({ opacity: '0', rates: [1] });

  await screen.rerender(<LiveMark outfit={look} pace={3} />);

  await expect.poll(seen).toEqual({ opacity: '1', rates: [3] });

  await screen.rerender(<LiveMark outfit={look} />);

  await expect.poll(seen).toEqual({ opacity: '0', rates: [1] });
});
