import { emulateTouch, swipe } from '@/test/helpers';
import { createRef } from 'react';
import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page } from 'vitest/browser';

import { SwipeBack } from './swipe-back';

function slideEnd(element: Element | null) {
  const [slide] = element?.getAnimations() ?? [];

  return new Promise((resolve) => {
    slide?.addEventListener('cancel', resolve);
    slide?.addEventListener('finish', resolve);
  });
}

test('leaving while a finished swipe slides away does not go back again', async () => {
  await page.viewport(414, 896);
  await emulateTouch();

  const onBack = vi.fn<() => void>();
  const ref = createRef<HTMLDivElement>();

  const view = (place: string) => (
    <SwipeBack behind='foo' onBack={onBack} place={place} ref={ref}>
      bar
    </SwipeBack>
  );

  const screen = await render(view('baz'));

  swipe(screen.getByText('bar').element(), [
    [0, 0, 0],
    [400, 0, 500],
  ]).finish(1000);

  const ended = slideEnd(ref.current);

  await screen.rerender(view('qux'));
  await ended;

  expect(onBack).not.toHaveBeenCalled();
});

test('a swipe that starts while the page slides back takes over', async () => {
  await page.viewport(414, 896);
  await emulateTouch();

  const ref = createRef<HTMLDivElement>();

  const screen = await render(
    <SwipeBack behind='foo' onBack={vi.fn()} place='baz' ref={ref}>
      bar
    </SwipeBack>
  );

  const bar = screen.getByText('bar').element();

  swipe(bar, [
    [0, 0, 0],
    [60, 0, 500],
  ]).finish(1000);

  const ended = slideEnd(ref.current);

  swipe(bar, [
    [0, 0, 2000],
    [213, 0, 2500],
  ]);

  await ended;

  expect(bar.getBoundingClientRect().left).toBe(207);
  await expect.element(screen.getByText('foo')).toBeVisible();
});

test('a finished swipe goes back, also when the page is touched while it slides away', async () => {
  await page.viewport(414, 896);
  await emulateTouch();

  const onBack = vi.fn<() => void>();

  const screen = await render(
    <SwipeBack behind='foo' onBack={onBack} place='baz' ref={createRef()}>
      bar
    </SwipeBack>
  );

  const bar = screen.getByText('bar').element();

  swipe(bar, [
    [0, 0, 0],
    [400, 0, 500],
  ]).finish(1000);

  swipe(bar, [
    [300, 0, 1050],
    [312, 0, 1100],
  ]).finish(1500);

  await expect.poll(() => onBack).toHaveBeenCalledOnce();
});
