import '@/index.css';
import { undoToast } from '@/lib/feel/notify';
import { emulateTouch } from '@/test/helpers';
import { expect, test } from 'vitest';
import { render } from 'vitest-browser-react';

import { Toaster } from './sonner';

test('the buttons on a toast get a 44px hit area on a touch screen', async () => {
  await emulateTouch();

  const screen = await render(<Toaster />);

  undoToast('foo', () => undefined);

  const smallest = (name: string) => {
    const { height, width } = getComputedStyle(
      screen.getByRole('button', { name }).element(),
      '::after'
    );

    return Math.round(Math.min(parseFloat(height), parseFloat(width)));
  };

  await expect
    .element(screen.getByRole('button', { name: 'Undo' }))
    .toBeVisible();

  expect(['Undo', 'Dismiss'].map(smallest)).toEqual([44, 44]);
});
