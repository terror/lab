import { AnswerActions } from '@/lib/chat/answer-actions';
import {
  emulateTouch,
  renderWithQuery,
  renderWithRouter,
} from '@/test/helpers';
import '@/index.css';
import { expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';

import { ImageCard } from './image-card';

const src = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200"><rect width="400" height="200" fill="#00f"/></svg>')}`;

function draw(surface: Element, points: [number, number][]) {
  const { height, left, top, width } = surface.getBoundingClientRect();

  const send = (type: string, [x, y]: [number, number]) =>
    surface.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        clientX: left + x * width,
        clientY: top + y * height,
        isPrimary: true,
      })
    );

  send('pointerdown', points[0]!);

  for (const point of points) {
    send('pointermove', point);
  }

  send('pointerup', points.at(-1)!);
}

async function colors(file: File, points: [number, number][]) {
  const bitmap = await createImageBitmap(file);
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  const context = canvas.getContext('2d')!;

  context.drawImage(bitmap, 0, 0);

  return points.map(([x, y]) =>
    Array.from(context.getImageData(x, y, 1, 1).data.subarray(0, 3))
  );
}

test('the part of a picture you draw around goes to the message', async () => {
  vi.spyOn(Element.prototype, 'setPointerCapture').mockReturnValue();

  const onMark = vi.fn<(name: string, marked: File) => void>();

  const { screen } = await renderWithQuery(
    <AnswerActions value={{ onMark }}>
      <ImageCard name='foo.png' src={src} />
    </AnswerActions>
  );

  await screen.getByRole('button', { name: 'Open foo.png' }).click();
  await screen.getByRole('button', { name: 'Mark a part' }).click();

  const add = screen.getByRole('button', { name: 'Add to message' });

  await expect.element(add).toBeDisabled();
  await expect
    .poll(() => document.querySelector('[data-slot=mark-picture] img'))
    .toHaveProperty('complete', true);

  const surface = document.querySelector('[data-slot=mark-picture]')!;

  draw(surface, [[0.5, 0.5]]);

  await expect.element(add).toBeDisabled();

  draw(surface, [
    [0.25, 0.25],
    [0.75, 0.25],
    [0.75, 0.75],
    [0.25, 0.75],
  ]);

  await add.click();

  await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument();
  await expect.poll(() => onMark.mock.calls.length).toBe(1);

  const [name, marked] = onMark.mock.calls[0]!;

  expect([name, marked.name]).toEqual(['foo.png', 'foo marked.png']);
  expect(
    await colors(marked, [
      [200, 50],
      [200, 100],
      [20, 20],
    ])
  ).toEqual([
    [255, 45, 85],
    [0, 0, 255],
    [0, 0, 255],
  ]);
});

test('a picture can be marked on a phone', async () => {
  await emulateTouch();
  await page.viewport(400, 700);
  vi.spyOn(Element.prototype, 'setPointerCapture').mockReturnValue();

  const onMark = vi.fn<(name: string, marked: File) => void>();

  const { screen } = await renderWithRouter(() => (
    <AnswerActions value={{ onMark }}>
      <ImageCard
        index={1}
        name='bar.png'
        pictures={[
          { name: 'foo.png', src },
          { name: 'bar.png', src },
        ]}
        src={src}
      />
    </AnswerActions>
  ));

  await screen.getByRole('button', { name: 'Open bar.png' }).click();
  await screen.getByRole('button', { name: 'Mark a part' }).click();
  await screen.getByRole('button', { name: 'Cancel' }).click();

  await expect
    .element(screen.getByRole('dialog', { name: 'bar.png' }))
    .toBeVisible();

  await screen.getByRole('button', { name: 'Mark a part' }).click();

  await expect
    .poll(() => document.querySelector('[data-slot=mark-picture] img'))
    .toHaveProperty('complete', true);

  draw(document.querySelector('[data-slot=mark-picture]')!, [
    [0.2, 0.2],
    [0.8, 0.2],
    [0.8, 0.8],
  ]);

  await screen.getByRole('button', { name: 'Add to message' }).click();

  await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument();
  await expect.poll(() => onMark.mock.calls[0]?.[0]).toBe('bar.png');
});

test('a picture outside a chat can’t be marked', async () => {
  const { screen } = await renderWithQuery(
    <ImageCard name='foo.png' src={src} />
  );

  await screen.getByRole('button', { name: 'Open foo.png' }).click();

  await expect
    .element(screen.getByRole('link', { name: 'Download' }))
    .toBeVisible();
  await expect
    .element(screen.getByRole('button', { name: 'Mark a part' }))
    .not.toBeInTheDocument();
});
