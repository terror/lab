import { random } from '@/lib/feel/seed';
import { painted, run, stage } from '@/test/scenes';
import { expect, test } from 'vitest';

import { fireflies } from './fireflies';

const day = new Date(2026, 0, 1);

test('typing draws fireflies to the box, and sending scatters them', () => {
  const performer = fireflies(day, random('foo'));

  const distances = () =>
    painted(performer)
      .filter(({ ink }) => ink === 'spark-yellow')
      .map(({ top }) => Math.abs(top - 220));

  for (let key = 0; key < 20; key++) {
    performer.cue('type', stage);
    run(performer, 0.5);
  }

  const near = distances();

  expect(near.length).toBe(5);
  expect(Math.max(...near)).toBeLessThan(80);

  performer.cue('send', stage);
  run(performer, 0.5);
  performer.cue('type', stage);

  expect(Math.max(...distances())).toBeGreaterThan(80);
});
