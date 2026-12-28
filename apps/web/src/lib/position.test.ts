import { afterEach, expect, test, vi } from 'vitest';

import { currentPosition } from './position';

afterEach(() => {
  delete window.ReactNativeWebView;
  delete window.labDesktop;
});

test('the Mac app looks up the position itself', async () => {
  const invoke = vi
    .fn()
    .mockResolvedValueOnce({ accuracy: 1.2, latitude: 3, longitude: 4 })
    .mockRejectedValueOnce('foo');

  window.labDesktop = { invoke };

  expect(await currentPosition()).toEqual({
    accuracy: 1,
    latitude: 3,
    longitude: 4,
  });

  await expect(currentPosition()).rejects.toThrow(
    'Couldn’t see your location. Allow access to it, or type an address instead.'
  );
});

test('the phone app looks up the position itself', async () => {
  const replies = ['{"accuracy":1.2,"latitude":3,"longitude":4}', 'null'];

  window.ReactNativeWebView = {
    postMessage: () =>
      window.dispatchEvent(
        new CustomEvent('lab:position', { detail: replies.shift() })
      ),
  };

  expect(await currentPosition()).toEqual({
    accuracy: 1,
    latitude: 3,
    longitude: 4,
  });

  await expect(currentPosition()).rejects.toThrow(
    'Couldn’t see your location. Allow access to it, or type an address instead.'
  );
});
