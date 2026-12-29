import { emulateTouch, renderWithQuery, swipe } from '@/test/helpers';
import '@/index.css';
import { expect, test } from 'vitest';
import { page } from 'vitest/browser';

import { ImageCard } from './image-card';

const src = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="400"/>')}`;

test('pictures on a phone fill the screen, scroll sideways and swipe away', async () => {
  await emulateTouch();
  await page.viewport(400, 700);

  const { screen } = await renderWithQuery(
    <ImageCard
      index={1}
      name='bar'
      pictures={[
        { name: 'foo', src },
        { name: 'bar', src },
      ]}
      src={src}
    />
  );

  await screen.getByRole('button', { name: 'Open bar' }).click();

  const dialog = screen.getByRole('dialog', { name: 'bar' });
  const surface = dialog.getByRole('group', { name: 'bar' });

  await expect.element(surface).toBeVisible();

  const { transform } = surface
    .element()
    .querySelector<HTMLElement>('[data-slot=pan-zoom-content]')!.style;

  expect(transform).toBe('translate(0px, 250px) scale(0.5)');

  dialog.getByRole('list').element().scrollLeft = 0;

  await expect
    .element(screen.getByRole('dialog', { name: 'foo' }))
    .toBeVisible();

  swipe(screen.getByRole('group', { name: 'foo' }).element(), [
    [0, 0, 0],
    [0, 200, 1000],
  ]).finish(2000);

  await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument();
});
