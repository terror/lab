import '@/index.css';
import { drag } from '@/test/helpers';
import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-react';

import { FileDrop } from './file-drop';

async function area(onFiles?: (files: File[]) => void) {
  const screen = await render(
    <FileDrop label='foo' onFiles={onFiles}>
      <p>bar</p>
      <p>baz</p>
    </FileDrop>
  );

  return {
    bar: screen.getByText('bar').element(),
    baz: screen.getByText('baz').element(),
    label: screen.getByText('foo'),
    unmount: () => screen.unmount(),
  };
}

test('the label stays while files cross what is inside and goes when they leave', async () => {
  const { bar, baz, label } = await area(vi.fn());

  drag('dragenter', bar, 'qux');
  drag('dragover', bar, 'qux');

  await expect.element(label).toBeVisible();

  drag('dragenter', baz, 'qux');
  drag('dragleave', bar, 'qux');

  await new Promise((resolve) => requestAnimationFrame(resolve));

  expect(label.query()).not.toBeNull();

  drag('dragleave', baz, 'qux');

  await expect.element(label).not.toBeInTheDocument();
});

test('files over the area land on its label, not on what is inside', async () => {
  const { bar, label } = await area(vi.fn());

  const { height, left, top, width } = bar.getBoundingClientRect();

  const under = () =>
    document
      .elementFromPoint(left + width / 2, top + height / 2)
      ?.closest('[data-slot=file-drop]');

  drag('dragover', bar, 'qux');

  await expect.element(label).toBeVisible();

  const over = under();

  drag('drop', bar, 'qux');

  await expect.element(label).not.toBeVisible();

  expect({ dropped: under(), over }).toEqual({
    dropped: null,
    over: document.querySelector('[data-slot=file-drop]'),
  });
});

test('a drag without files is left to the browser, and files nobody takes are refused', async () => {
  const onFiles = vi.fn();

  const taken = await area(onFiles);

  const text = [drag('dragover', taken.bar), drag('drop', taken.bar)];

  await taken.unmount();

  const refused = await area();

  const files = [
    drag('dragover', refused.bar, 'qux'),
    drag('drop', refused.bar, 'qux'),
  ];

  await new Promise((resolve) => requestAnimationFrame(resolve));

  expect({
    calls: onFiles.mock.calls,
    files,
    shown: refused.label.query(),
    text,
  }).toEqual({
    calls: [],
    files: [false, false],
    shown: null,
    text: [true, true],
  });
});

function mark() {
  return document.querySelector<SVGElement>('[data-slot=live-mark]');
}

test('the flask opens as files get near and swallows them when they drop', async () => {
  const onFiles = vi.fn();

  const { bar, label } = await area(onFiles);

  drag('dragover', bar, 'qux');

  await expect.element(label).toBeVisible();

  const { height, left, top, width } = mark()!.getBoundingClientRect();

  const dataTransfer = new DataTransfer();

  dataTransfer.items.add(new File(['qux'], 'qux'));

  bar.dispatchEvent(
    new DragEvent('dragover', {
      bubbles: true,
      cancelable: true,
      clientX: left + width / 2,
      clientY: top + height / 2,
      dataTransfer,
    })
  );

  const open = [
    mark()?.dataset.state,
    mark()?.style.getPropertyValue('--near'),
  ];

  drag('drop', bar, 'qux');

  await expect.poll(() => mark()?.dataset.state).toBe('swallow');

  expect({ files: onFiles.mock.calls.length, open }).toEqual({
    files: 1,
    open: ['open', '1.00'],
  });

  await expect.poll(mark).toBeNull();
});
