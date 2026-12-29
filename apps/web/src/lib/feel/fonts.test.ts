import '@/index.css';
import { renderHookWithQuery, stubFetch } from '@/test/helpers';
import { defaultPreferences } from '@lab/protocol/preferences';
import { expect, test } from 'vitest';

import { rootSize, useFonts } from './fonts';

test('the page starts in Inter', async () => {
  stubFetch(() => Response.json({ preferences: defaultPreferences }));

  await renderHookWithQuery(() => useFonts());

  await expect.poll(() => document.documentElement.dataset.font).toBe('inter');

  expect([
    getComputedStyle(document.documentElement).fontFamily.split(', ')[0],
    (await document.fonts.load('16px Inter')).length,
  ]).toEqual(['Inter', 1]);

  document.documentElement.removeAttribute('style');
  delete document.documentElement.dataset.font;
  delete document.documentElement.dataset.codeFont;
});

test('saved fonts and size apply to the whole page', async () => {
  stubFetch(() =>
    Response.json({
      preferences: {
        ...defaultPreferences,
        codeFont: 'Bar',
        font: 'Foo',
        fontSize: 20,
      },
    })
  );

  const code = document.createElement('code');

  document.body.append(code);

  await renderHookWithQuery(() => useFonts());

  const applied = () => {
    const page = getComputedStyle(document.documentElement);

    return [
      page.fontFamily.split(', ')[0],
      getComputedStyle(code).fontFamily.split(', ')[0],
      page.fontSize,
    ];
  };

  await expect.poll(applied).toEqual(['Foo', 'Bar', '20px']);

  code.remove();
  document.documentElement.removeAttribute('style');
  delete document.documentElement.dataset.font;
  delete document.documentElement.dataset.codeFont;
});

test('text follows the size set on the phone, within what Lab can lay out', () => {
  expect([rootSize(16, 1), rootSize(16, 1.25), rootSize(16, 3)]).toEqual([
    '100%',
    '125%',
    '150%',
  ]);
});
