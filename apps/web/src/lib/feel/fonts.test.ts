import '@/index.css';
import { renderHookWithQuery, stubFetch } from '@/test/helpers';
import { defaultPreferences } from '@lab/protocol/preferences';
import { expect, test } from 'vitest';

import { useFonts } from './fonts';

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
