import { renderWithQuery } from '@/test/helpers';
import { expect, test } from 'vitest';

import { Flask } from './flask';

test('each part of the flask fills with what it stands for', async () => {
  const { screen } = await renderWithQuery(
    <Flask
      contents={{ files: true, instructions: false, memories: true }}
      lit='files'
    />
  );

  expect(
    [...screen.container.querySelectorAll('g')].map((part) => [
      part.dataset.part,
      part.dataset.dim,
      part.querySelector<SVGPathElement>('path:last-child')?.style.transform,
    ])
  ).toEqual([
    ['instructions', 'true', 'scaleY(0)'],
    ['files', undefined, 'scaleY(1)'],
    ['memories', 'true', 'scaleY(1)'],
  ]);
});
