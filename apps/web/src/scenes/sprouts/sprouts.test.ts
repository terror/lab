import { random } from '@/lib/feel/seed';
import { painted, run, stage } from '@/test/scenes';
import { expect, test } from 'vitest';

import { sprouts } from './sprouts';

const day = new Date(2026, 0, 1);

test('typing brings every sprout into flower, and sending bends them', () => {
  const performer = sprouts(day, random('foo'));

  const petals = () =>
    painted(performer).filter(({ ink }) => ink.startsWith('spark'));

  for (let key = 0; key < 400; key++) {
    run(performer, 0.2);
    performer.cue('type', stage);
  }

  const upright = petals();

  expect(upright.length).toBe(40);

  performer.cue('send', stage);

  const total = (rects: typeof upright) =>
    rects.reduce((sum, { left }) => sum + left, 0);

  expect(total(petals())).toBeGreaterThan(total(upright));
});
