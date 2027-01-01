import '@/index.css';
import { afterEach, expect, test } from 'vitest';
import { render } from 'vitest-browser-react';

import { Switch } from './switch';

afterEach(() => {
  document.documentElement.style.fontSize = '';
});

function inside(outer: DOMRect, inner: DOMRect) {
  return (
    inner.top >= outer.top &&
    inner.bottom <= outer.bottom &&
    inner.left >= outer.left &&
    inner.right <= outer.right
  );
}

test('the thumb of a switch fits its track at a larger text size', async () => {
  document.documentElement.style.fontSize = '24px';

  const screen = await render(<Switch aria-label='foo' checked />);
  const track = screen.getByRole('switch').element();
  const thumb = track.querySelector('[data-slot=switch-thumb]');

  expect(
    thumb &&
      inside(track.getBoundingClientRect(), thumb.getBoundingClientRect())
  ).toBe(true);
});
