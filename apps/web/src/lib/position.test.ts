import { expect, test, vi } from 'vitest';

import { currentPosition } from './position';

test('the Mac app looks up the position itself', async () => {
  const invoke = vi
    .fn()
    .mockResolvedValueOnce({ accuracy: 1.2, latitude: 3, longitude: 4 })
    .mockRejectedValueOnce('foo');

  vi.stubGlobal('labDesktop', { invoke });

  expect(await currentPosition()).toEqual({
    accuracy: 1,
    latitude: 3,
    longitude: 4,
  });

  await expect(currentPosition()).rejects.toThrow(
    'Couldn’t see your location. Allow access to it, or type an address instead.'
  );
});
