import '@/index.css';
import { renderWithQuery, requestUrl, stubFetch } from '@/test/helpers';
import { defaultPreferences } from '@lab/server/schemas';
import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';

import { Appearance } from './appearance';

test('fonts and their size save to the account', async () => {
  let preferences = defaultPreferences;

  const fetch = stubFetch((_url, init) => {
    if (init?.method === 'PATCH' && typeof init.body === 'string') {
      preferences = { ...preferences, ...JSON.parse(init.body) };
    }

    return Response.json({ preferences });
  });

  const { screen } = await renderWithQuery(<Appearance />);

  const font = screen.getByRole('group', { exact: true, name: 'Font' });

  await font.getByRole('button', { name: 'Serif' }).click();
  await font.getByRole('button', { name: 'Custom' }).click();

  const name = screen.getByRole('textbox', { exact: true, name: 'Font name' });

  await name.fill('foo;');

  await expect
    .element(
      screen.getByText(
        'Use letters, numbers, spaces, dots, dashes, and underscores.'
      )
    )
    .toBeVisible();

  await name.fill('Foo');
  await screen.getByRole('button', { name: 'Use' }).click();

  await expect
    .element(
      screen.getByText(
        'Lab can’t find Foo on this device, so it’s using the system font.'
      )
    )
    .toBeVisible();

  screen.getByRole('slider', { name: 'Font size' }).element().focus();
  await userEvent.keyboard('{ArrowRight}');
  await expect.element(screen.getByText('17 px')).toBeVisible();
  await screen.getByRole('button', { name: 'Reset' }).click();

  await expect
    .poll(() =>
      fetch.mock.calls
        .filter(([, init]) => init?.method === 'PATCH')
        .map(([input, init]) => [requestUrl(input).pathname, init?.body])
    )
    .toEqual([
      ['/api/preferences', JSON.stringify({ font: 'serif' })],
      ['/api/preferences', JSON.stringify({ font: 'Foo' })],
      ['/api/preferences', JSON.stringify({ fontSize: 17 })],
      ['/api/preferences', JSON.stringify({ fontSize: 16 })],
    ]);
});

test('settings fit a phone at the largest size', async () => {
  await page.viewport(390, 844);

  document.documentElement.style.fontSize = '150%';

  stubFetch(() =>
    Response.json({ preferences: { ...defaultPreferences, fontSize: 24 } })
  );

  const { screen } = await renderWithQuery(<Appearance />);

  await expect.element(screen.getByText('24 px')).toBeVisible();

  const overflowing = screen
    .getByRole('button')
    .elements()
    .concat(screen.getByText('24 px').element())
    .filter((element) => element.getBoundingClientRect().right > 390)
    .map((element) => element.textContent);

  expect(overflowing).toEqual([]);

  document.documentElement.removeAttribute('style');
});
