import { renderWithQuery } from '@/test/helpers';
import { flushSync } from 'react-dom';
import { expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';
import '@/index.css';

import { PanZoom } from './pan-zoom';

const home = { scale: 0.5, x: 16, y: 48 };

function round(value: number) {
  return Math.round(value * 100) / 100;
}

async function open(fill = false) {
  const { screen } = await renderWithQuery(
    <div style={{ height: 264, width: 432 }}>
      <PanZoom
        className={fill ? 'h-full' : undefined}
        content={{ height: 400, width: 800 }}
        fill={fill}
        label='foo'
      >
        bar
      </PanZoom>
    </div>
  );

  const surface = screen.getByRole('group', { name: 'foo' }).element();
  const { left, top } = surface.getBoundingClientRect();

  const view = () => {
    const { a, e, f } = new DOMMatrix(
      surface.querySelector<HTMLElement>('[data-slot=pan-zoom-content]')?.style
        .transform
    );

    return { scale: round(a), x: round(e), y: round(f) };
  };

  const at = (x: number, y: number) => ({
    bubbles: true,
    cancelable: true,
    clientX: left + x,
    clientY: top + y,
  });

  await expect.poll(view).toEqual(home);

  return { at, screen, surface, view };
}

test('a pinch zooms around the pointer', async () => {
  const { at, surface, view } = await open();

  surface.dispatchEvent(
    new WheelEvent('wheel', { ...at(116, 98), ctrlKey: true, deltaY: -20 })
  );

  await expect.poll(view).toEqual({ scale: 0.61, x: -6.14, y: 36.93 });

  surface.dispatchEvent(
    new WheelEvent('wheel', { ...at(116, 98), ctrlKey: true, deltaY: 30 })
  );

  await expect.poll(view).toEqual(home);

  const gesture = (type: string, scale: number) =>
    surface.dispatchEvent(
      Object.assign(new MouseEvent(type, at(116, 98)), { scale })
    );

  gesture('gesturestart', 1);
  gesture('gesturechange', 1.5);
  gesture('gesturechange', 2);

  await expect.poll(view).toEqual({ scale: 1, x: -84, y: -2 });
});

async function scroll(fill: boolean) {
  const { at, screen, surface, view } = await open(fill);

  await screen.getByRole('button', { name: 'Zoom in' }).click();

  await expect.poll(() => view().scale).toBe(0.7);

  const before = view();

  const event = new WheelEvent('wheel', {
    ...at(1, 1),
    deltaX: 5,
    deltaY: 9,
  });

  flushSync(() => surface.dispatchEvent(event));

  const after = view();

  await screen.unmount();

  return {
    moved: [Math.round(after.x - before.x), Math.round(after.y - before.y)],
    prevented: event.defaultPrevented,
  };
}

test('scrolling moves the page inline and the content in full screen', async () => {
  expect([await scroll(false), await scroll(true)]).toEqual([
    { moved: [0, 0], prevented: false },
    { moved: [-5, -9], prevented: true },
  ]);
});

test('dragging never loses the content', async () => {
  const { at, surface, view } = await open();

  surface.dispatchEvent(new MouseEvent('dblclick', at(216, 148)));

  await expect.poll(() => view().scale).toBe(0.98);

  const pointer = (type: string, x: number, y: number, pointerId = 1) =>
    surface.dispatchEvent(new PointerEvent(type, { ...at(x, y), pointerId }));

  surface.setPointerCapture = () => undefined;

  pointer('pointerdown', 200, 100);
  pointer('pointermove', 5000, 5000);

  await expect.poll(view).toEqual({ scale: 0.98, x: 16, y: 48 });

  pointer('pointermove', -9000, -9000);

  await expect.poll(view).toEqual({ scale: 0.98, x: -368, y: -144 });

  pointer('pointerup', -9000, -9000);

  surface.dispatchEvent(new MouseEvent('dblclick', at(216, 148)));

  await expect.poll(view).toEqual(home);

  pointer('pointerdown', 116, 148);
  pointer('pointerdown', 316, 148, 2);
  pointer('pointermove', 416, 148, 2);

  await expect.poll(view).toEqual({ scale: 0.75, x: -34, y: -2 });
});

test('the keyboard zooms, moves and fits', async () => {
  const { surface, view } = await open();

  (surface as HTMLElement).focus();

  await userEvent.keyboard('+');
  await expect.poll(view).toEqual({ scale: 0.7, x: -64, y: 14.4 });

  await userEvent.keyboard('{ArrowRight}');
  await expect.poll(view).toEqual({ scale: 0.7, x: -112, y: 14.4 });

  await userEvent.keyboard('-');
  await expect.poll(view).toEqual(home);

  await userEvent.keyboard('+0');
  await expect.poll(view).toEqual(home);
});
