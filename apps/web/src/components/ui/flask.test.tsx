import { renderWithQuery } from '@/test/helpers';
import { expect, test } from 'vitest';

import { Flask } from './flask';

test('each part of the flask fills with what it stands for', async () => {
  const { screen } = await renderWithQuery(
    <Flask contents={{ files: true, instructions: false, memories: true }} />
  );

  expect(
    [...screen.container.querySelectorAll('g')].map((part) => [
      part.dataset.part,
      part.querySelector<SVGPathElement>('path:last-child')?.style.transform,
    ])
  ).toEqual([
    ['instructions', 'scaleY(0)'],
    ['files', 'scaleY(1)'],
    ['memories', 'scaleY(1)'],
  ]);
});
