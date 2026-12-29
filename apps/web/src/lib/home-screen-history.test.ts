import { expect, test, vi } from 'vitest';

import { homeScreenHistory } from './home-screen-history';

test('the home screen app leaves nothing for the phone to swipe back to', () => {
  const { href } = window.location;

  vi.stubGlobal('navigator', { maxTouchPoints: 5, standalone: true });

  window.history.replaceState(null, '', '/foo?bar=baz');

  const { length } = window.history;
  const history = homeScreenHistory();

  const seen = () => [
    history?.location.href,
    `${window.location.pathname}${window.location.search}`,
    window.history.length,
  ];

  expect(history?.location.href).toBe('/foo?bar=baz');

  history?.push('/qux');

  expect(seen()).toEqual(['/qux', '/qux', length]);

  history?.back();

  expect(seen()).toEqual(['/foo?bar=baz', '/foo?bar=baz', length]);

  window.history.replaceState(null, '', href);
});
