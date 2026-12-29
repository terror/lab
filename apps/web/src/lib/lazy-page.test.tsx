import { Suspense } from 'react';
import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-react';

import { lazyPage } from './lazy-page';
import { reloadWindow } from './reload';

vi.mock('./reload', () => ({ reloadWindow: vi.fn<() => void>() }));

const key = 'tanstack_router_reload:foo';
const missing = 'Importing a module script failed.';

const Missing = lazyPage(() => Promise.reject(new Error(missing)));

function page() {
  return (
    <Suspense>
      <Missing />
    </Suspense>
  );
}

test('a page that loads lets a later missing page reload the window again', async () => {
  window.sessionStorage.setItem(key, '1');

  await lazyPage(() => Promise.reject(new Error('foo'))).preload?.();

  const before = window.sessionStorage.getItem(key);

  await lazyPage(() => Promise.resolve({ default: () => null })).preload?.();

  expect([before, window.sessionStorage.getItem(key)]).toEqual(['1', null]);
});

test('a missing page stays quiet while the window reloads', async () => {
  const screen = await render(page());

  await expect
    .poll(() =>
      window.sessionStorage.getItem(`tanstack_router_reload:${missing}`)
    )
    .toBe('1');

  await screen.rerender(page());

  expect(reloadWindow).toHaveBeenCalledOnce();
});
