import '@/index.css';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { emulateTouch } from '@/test/helpers';
import { expect, onTestFinished, test, vi } from 'vitest';
import { render } from 'vitest-browser-react';

import { watchKeyboard } from './keyboard';

test('a dialog stays above the keyboard', async () => {
  const viewport = Object.assign(new EventTarget(), {
    height: document.documentElement.clientHeight,
    offsetTop: 0,
    scale: 1,
  });

  const resize = (height: number) => {
    viewport.height = height;
    viewport.dispatchEvent(new Event('resize'));
  };

  const full = viewport.height;

  onTestFinished(() => resize(full));

  vi.stubGlobal('visualViewport', viewport);

  watchKeyboard();

  const screen = await render(
    <Dialog open>
      <DialogContent aria-describedby={undefined}>
        <DialogTitle>foo</DialogTitle>
        <div className='h-150' />
      </DialogContent>
    </Dialog>
  );

  const edges = () => {
    const { bottom, top } = screen
      .getByRole('dialog')
      .element()
      .getBoundingClientRect();

    return [Math.round(top), Math.round(bottom)];
  };

  await expect.poll(edges).toEqual([112, 784]);

  resize(300);

  await expect.poll(edges).toEqual([16, 284]);

  resize(full);

  await expect.poll(edges).toEqual([112, 784]);
});

test('leaving on a phone puts the keyboard away', async () => {
  await emulateTouch();

  watchKeyboard();

  const screen = await render(<textarea aria-label='foo' />);

  const field = screen.getByLabelText('foo');

  await field.click();

  await expect.element(field).toHaveFocus();

  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');

  document.dispatchEvent(new Event('visibilitychange'));

  await expect.element(field).not.toHaveFocus();
});
