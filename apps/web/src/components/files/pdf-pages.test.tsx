import { scannedPdf } from '@/test/files';
import { stubFetch } from '@/test/helpers';
import { expect, test } from 'vitest';
import { render } from 'vitest-browser-react';

import { PdfPages } from './pdf-pages';

test('a long pdf says where its preview ends', async () => {
  stubFetch(() => new Response(scannedPdf(51)));

  const screen = await render(<PdfPages url='foo' />);

  await expect
    .element(
      screen.getByText(
        'These are the first 50 pages. Download the PDF to see the rest.'
      )
    )
    .toBeVisible();

  expect(screen.container.querySelectorAll('canvas').length).toBe(50);
});

test('a pdf that fails to load can be tried again', async () => {
  stubFetch(() => new Response(scannedPdf(1))).mockResolvedValueOnce(
    new Response(null, { status: 500 })
  );

  const screen = await render(<PdfPages url='foo' />);

  await screen.getByRole('button', { name: 'Retry' }).click();

  await expect
    .element(screen.getByRole('img', { name: 'Page 1' }))
    .toBeVisible();
});

test('a pdf that is gone says so', async () => {
  stubFetch(() => new Response(null, { status: 404 }));

  const screen = await render(<PdfPages url='foo' />);

  await expect
    .element(screen.getByText('This file isn’t available'))
    .toBeVisible();
});
