import { random } from '@/lib/feel/seed';
import { painted, run, stage } from '@/test/scenes';
import { expect, test } from 'vitest';

import { stars } from './stars';

const day = new Date(2026, 0, 1);

test('typing lights a star, and sending launches three meteors', () => {
  const performer = stars(day, random('foo'));

  const lit = () =>
    painted(performer).filter(({ ink }) => ink === 'spark-yellow').length;

  performer.step(0, stage);
  performer.cue('type', stage);

  expect(lit()).toBe(3);

  run(performer, 1);
  performer.cue('send', stage);

  expect(lit()).toBe(42);
});

function seen(date: number) {
  const performer = stars(new Date(2026, 7, date), random('foo'));

  let frames = 0;

  for (let second = 0; second < 300; second++) {
    run(performer, 1);

    frames += painted(performer).some(({ ink }) => ink === 'spark-yellow')
      ? 1
      : 0;
  }

  return frames;
}

test('meteors come more often on the nights of the shower', () => {
  expect(seen(12)).toBeGreaterThan(2 * seen(10));
  expect(seen(14)).toBe(seen(10));
});
