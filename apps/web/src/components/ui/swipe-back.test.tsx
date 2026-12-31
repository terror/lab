import { emulateTouch, swipe } from '@/test/helpers';
import { createRef } from 'react';
import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page } from 'vitest/browser';

import { SwipeBack } from './swipe-back';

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

  const [slide] = ref.current?.getAnimations() ?? [];

  const ended = new Promise((resolve) => {
    slide?.addEventListener('cancel', resolve);
    slide?.addEventListener('finish', resolve);
  });

  await screen.rerender(view('qux'));
  await ended;

  expect(onBack).not.toHaveBeenCalled();
});
