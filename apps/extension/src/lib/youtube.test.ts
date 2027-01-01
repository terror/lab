import { expect, test } from 'bun:test';

import { isVideo } from './youtube';

test('only YouTube’s videos have a transcript to look for', () => {
  const videos = [
    'https://www.youtube.com/watch?v=foo',
    'https://youtube.com/shorts/foo',
    'https://www.youtube.com/@foo',
    'https://notyoutube.com/watch?v=foo',
  ].map(isVideo);

  expect(videos).toEqual([true, true, false, false]);
});
