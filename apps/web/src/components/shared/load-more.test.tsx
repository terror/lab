import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-react';

import { LoadMore } from './load-more';

test('a list loads more when it comes into view in the same moment it is first seen', async () => {
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      disconnect = vi.fn();
      observe: () => void;

      constructor(notify: (entries: { isIntersecting: boolean }[]) => void) {
        this.observe = () =>
          notify([{ isIntersecting: false }, { isIntersecting: true }]);
      }
    }
  );

  const onLoadMore = vi.fn();

  await render(<LoadMore onLoadMore={onLoadMore} />);

  expect(onLoadMore).toHaveBeenCalledOnce();
});
