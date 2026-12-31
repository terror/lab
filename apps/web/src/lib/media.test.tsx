import { expect, test, vi } from 'vitest';
import { renderHook } from 'vitest-browser-react';

import { useMediaQuery } from './media';

test('a screen size is listened to once, however often its reader renders', async () => {
  const listen = vi.spyOn(MediaQueryList.prototype, 'addEventListener');

  const { rerender, result } = await renderHook(
    (query?: string) => useMediaQuery(query ?? '(min-width: 1px)'),
    { initialProps: '(min-width: 1px)' }
  );

  await rerender('(min-width: 1px)');
  await rerender('(min-width: 1px)');

  expect(listen).toHaveBeenCalledTimes(1);

  await rerender('(max-width: 1px)');

  expect(listen).toHaveBeenCalledTimes(2);
  expect(result.current).toBe(false);
});
