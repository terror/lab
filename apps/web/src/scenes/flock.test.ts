import { random } from '@/lib/feel/seed';
import { run, stage } from '@/test/scenes';
import { expect, test } from 'vitest';

import { flock } from './flock';

test('a flock perches, startles one at a time, scatters, and comes back', () => {
  const birds = flock({
    count: 5,
    perchAt: ({ top }, along) => ({ x: along * 100, y: top }),
    random: random('foo'),
    speed: 80,
  });

  const perched = () => birds.each().filter((bird) => bird.perched).length;

  run(birds, 1);

  const before = perched();

  birds.cue('type', stage);
  birds.cue('type', stage);

  expect(perched()).toBe(before - 1);

  birds.cue('send', stage);

  expect(perched()).toBe(0);

  run(birds, 25);

  expect(perched()).toBeGreaterThan(0);
});
