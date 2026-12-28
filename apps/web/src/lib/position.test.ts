import { afterEach, expect, test } from 'vitest';

import { currentPosition } from './position';

afterEach(() => {
  delete window.ReactNativeWebView;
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
