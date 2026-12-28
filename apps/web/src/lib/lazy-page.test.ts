import { expect, test } from 'vitest';

import { lazyPage } from './lazy-page';

const key = 'tanstack_router_reload:foo';

test('a page that loads lets a later missing page reload the window again', async () => {
  window.sessionStorage.setItem(key, '1');

  await lazyPage(() => Promise.reject(new Error('foo'))).preload?.();

  const missing = window.sessionStorage.getItem(key);

  await lazyPage(() => Promise.resolve({ default: () => null })).preload?.();

  expect([missing, window.sessionStorage.getItem(key)]).toEqual(['1', null]);
});
