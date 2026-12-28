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
