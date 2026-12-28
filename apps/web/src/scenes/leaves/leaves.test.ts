import { random } from '@/lib/feel/seed';
import { painted, run, stage } from '@/test/scenes';
import { expect, test } from 'vitest';

import { leaves } from './leaves';

const day = new Date(2026, 0, 1);

test('leaves pile on the box, typing kicks one off, and sending clears it', () => {
  const performer = leaves(day, random('foo'));

  const piled = () =>
    painted(performer).filter(
      ({ bottom, left }) => bottom === 200 && left >= 122 && left < 278
    ).length / 3;

  run(performer, 600);

  expect(piled()).toBe(9);

  performer.cue('type', stage);
  run(performer, 0.2);

  expect(piled()).toBe(8);

  performer.cue('send', stage);
  run(performer, 0.2);

  expect(piled()).toBe(0);
});
