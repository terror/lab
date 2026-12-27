import '@/index.css';
import { emulateTouch } from '@/test/helpers';
import { expect, test } from 'vitest';
import { render } from 'vitest-browser-react';

import { HomeFrame } from './home-frame';

test('the anchor stays at 38% of the frame while what sits above fits, holds at 14rem in a short frame, leaves room for the box in a very short one, and gives way before anything above is cut off', async () => {
  const tops = [];

  for (const [height, lines] of [
    ['h-200', 1],
    ['h-200', 5],
    ['h-125', 5],
    ['h-75', 1],
    ['h-125', 9],
  ] as const) {
    const screen = await render(
      <div className={height}>
        <HomeFrame
          above={Array.from({ length: lines }, (_, index) => (
            <p key={index}>foo</p>
          ))}
        >
          bar
        </HomeFrame>
      </div>
    );

    const frame = screen.container.querySelector('[data-slot=home-frame]');
    const anchor = screen.container.querySelector('[data-slot=home-anchor]');

    tops.push(
      Math.round(
        (anchor?.getBoundingClientRect().top ?? 0) -
          (frame?.getBoundingClientRect().top ?? 0)
      )
    );

    await screen.unmount();
  }

  expect(tops).toEqual([304, 304, 224, 172, 372]);
});

test('on a phone the box docks at the bottom of the frame and what sits above it is centered in the space left', async () => {
  await emulateTouch();

  const screen = await render(
    <div className='h-125'>
      <HomeFrame above={<p>foo</p>}>bar</HomeFrame>
    </div>
  );

  const frame = screen.container
    .querySelector('[data-slot=home-frame]')
    ?.getBoundingClientRect();

  const anchor = screen.container
    .querySelector('[data-slot=home-anchor]')
    ?.getBoundingClientRect();

  const above = screen.getByText('foo').element().getBoundingClientRect();

  expect(Math.round((frame?.bottom ?? 0) - (anchor?.bottom ?? 0))).toBe(0);

  expect(
    Math.round(
      above.top - (frame?.top ?? 0) - ((anchor?.top ?? 0) - above.bottom)
    )
  ).toBe(0);
});
