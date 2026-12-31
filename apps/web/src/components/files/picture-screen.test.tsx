import { usePath, useSkipClosed } from '@/lib/location';
import { emulateTouch, renderWithRouter, swipe } from '@/test/helpers';
import '@/index.css';
import { StrictMode } from 'react';
import { expect, test } from 'vitest';
import { page } from 'vitest/browser';

import { ImageCard } from './image-card';

const src = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="400"/>')}`;

test('pictures on a phone fill the screen, scroll sideways and swipe away', async () => {
  await emulateTouch();
  await page.viewport(400, 700);

  const { screen } = await renderWithRouter(() => (
    <ImageCard
      index={1}
      name='bar'
      pictures={[
        { name: 'foo', src },
        { name: 'bar', src },
      ]}
      src={src}
    />
  ));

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

test('going back closes a picture on a phone, and closing it leaves nothing to go back to', async () => {
  await emulateTouch();
  await page.viewport(400, 700);

  const { router, screen } = await renderWithRouter(
    () => (
      <StrictMode>
        <ImageCard name='foo' src={src} />
      </StrictMode>
    ),
    { path: '/foo' }
  );

  router.history.push('/bar');

  const picture = screen.getByRole('button', { name: 'Open foo' });
  const dialog = screen.getByRole('dialog', { name: 'foo' });

  await picture.click();
  await expect.element(dialog).toBeVisible();

  router.history.back();

  await expect.element(dialog).not.toBeInTheDocument();
  expect(router.state.location.href).toBe('/bar');

  await picture.click();
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect.element(dialog).not.toBeInTheDocument();

  router.history.back();

  await expect.poll(() => router.state.location.href).toBe('/foo');
});

function Page() {
  useSkipClosed();

  return usePath() === '/bar' && <ImageCard name='foo' src={src} />;
}

test('going back skips a picture that closed when you left the page', async () => {
  await emulateTouch();
  await page.viewport(400, 700);

  const { router, screen } = await renderWithRouter(
    () => (
      <StrictMode>
        <Page />
      </StrictMode>
    ),
    { path: '/foo' }
  );

  router.history.push('/bar');

  await screen.getByRole('button', { name: 'Open foo' }).click();
  await expect
    .element(screen.getByRole('dialog', { name: 'foo' }))
    .toBeVisible();

  router.history.push('/baz');

  await expect.poll(() => router.state.location.href).toBe('/baz');

  router.history.back();

  await expect.poll(() => router.state.location.href).toBe('/bar');

  router.history.back();

  await expect.poll(() => router.state.location.href).toBe('/foo');
});
