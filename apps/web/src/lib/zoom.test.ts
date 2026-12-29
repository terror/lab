import { expect, test } from 'vitest';

import { pageZoom } from './zoom';

function zoom(devicePixelRatio: number, innerWidth: number) {
  return pageZoom({ devicePixelRatio, innerWidth, outerWidth: 1500 });
}

test('the zoom of the page is told apart from the density of the screen', () => {
  expect({
    panel: zoom(2, 1100),
    plain: zoom(2, 1500),
    zoomed: zoom(2.5, 1200),
  }).toEqual({ panel: 1, plain: 1, zoomed: 1.25 });
});
