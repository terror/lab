import { expect, test, vi } from 'vitest';

import { locate } from './locate';

test('locating a result scrolls to it, focuses it and washes it again each time', () => {
  const target = document.createElement('div');

  target.id = 'foo:bar';
  target.tabIndex = -1;
  document.body.append(target);

  const scroll = vi.spyOn(target, 'scrollIntoView');

  const washes = new MutationObserver(() => undefined);

  washes.observe(target, { attributeFilter: ['data-located'] });

  const nearest = [{ behavior: 'smooth', block: 'nearest' }];

  const found = [locate('foo:bar'), locate('baz')];

  const first = washes.takeRecords().length;

  locate('foo:bar');

  expect({
    focused: document.activeElement === target,
    found,
    washed: [first, washes.takeRecords().length],
    scrolled: scroll.mock.calls,
  }).toEqual({
    focused: true,
    found: [true, false],
    washed: [1, 2],
    scrolled: [nearest, nearest],
  });

  target.remove();
});
