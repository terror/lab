import { expect, test, vi } from 'vitest';

import { download } from './download';

test('a downloaded file stays available while it saves', () => {
  vi.useFakeTimers();

  const click = vi
    .spyOn(HTMLAnchorElement.prototype, 'click')
    .mockImplementation(() => {});

  const revoke = vi.spyOn(URL, 'revokeObjectURL');

  download('foo', new Blob(['bar']));

  expect(click).toHaveBeenCalledOnce();
  expect(revoke).not.toHaveBeenCalled();

  vi.runAllTimers();

  expect(revoke).toHaveBeenCalledOnce();
});
