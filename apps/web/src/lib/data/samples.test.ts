import { expect, test } from 'vitest';

import type { Ready } from './capabilities';
import { homeSamples, scheduledSamples } from './samples';

function asks(ready: Ready) {
  return [...homeSamples(ready), ...scheduledSamples(ready)].flatMap(
    ({ prompt }) =>
      /^Make an image|, search for|Make a picture/.exec(prompt) ?? []
  );
}

test('samples only ask for what the workspace has set up', () => {
  expect([
    asks({ images: true, web: true }),
    asks({ images: false, web: false }),
  ]).toEqual([['Make an image', ', search for', 'Make a picture'], []]);
});
