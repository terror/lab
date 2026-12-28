import '@/index.css';
import { composer, files } from '@/test/composer';
import { renderWithQuery, stubFetch } from '@/test/helpers';
import { expect, test, vi } from 'vitest';

const matchMedia = window.matchMedia.bind(window);

test('on a phone the attach menu opens as a sheet', async () => {
  stubFetch(() => Response.json({ default: null, models: [] }));

  vi.spyOn(window, 'matchMedia').mockImplementation((query) =>
    matchMedia(
      query === '(pointer: coarse) and (max-width: 767px)' ? 'all' : query
    )
  );

  const { screen } = await renderWithQuery(composer());

  await screen.getByRole('button', { name: 'Add photos and files' }).click();

  const sheet = screen.getByRole('dialog', { name: 'Add to your message' });

  await expect.element(sheet).toBeVisible();

  expect(
    [...sheet.element().querySelectorAll('button')].map(
      (button) => button.textContent
    )
  ).toEqual(['Add photos and files', 'Add from library']);
});

test('a message with no room for more files can still start in the background', async () => {
  stubFetch(() => Response.json({ default: null, models: [] }));

  const onBackground = vi.fn();

  const { screen } = await renderWithQuery(
    composer({ attachments: [...files, ...files.slice(0, 1)], onBackground })
  );

  await screen.getByRole('button', { name: 'Add photos and files' }).click();
  await screen.getByRole('menuitem', { name: /^Start in background/ }).click();

  expect(onBackground.mock.calls).toEqual([['']]);
});
