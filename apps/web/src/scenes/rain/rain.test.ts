import { random } from '@/lib/feel/seed';
import { painted, run, stage } from '@/test/scenes';
import { expect, test } from 'vitest';

import type { Performer } from '../scene';
import { rain } from './rain';

const narrow = { ...stage, box: { ...stage.box, width: 84 } };

function drawn(performer: Performer) {
  const rects = painted(performer, narrow);

  return {
    rim: rects.slice(-10).map(({ width }) => width),
    spilled: rects.filter(
      ({ bottom, left, top }) => left > 184 && left < 204 && bottom - top === 12
    ).length,
  };
}

const full = Array.from({ length: 10 }, () => 4);
const dry = Array.from({ length: 10 }, () => 0);

test('rain fills the rim of the box, typing tips it over the right edge, and sending empties it', () => {
  const performer = rain(new Date(2026, 3, 1), random('foo'));

  run(performer, 600, narrow);

  expect(drawn(performer).rim).toEqual(full);

  const before = drawn(performer).spilled;

  for (let key = 0; key < 3; key++) {
    performer.cue('type', narrow);
    run(performer, 0.2, narrow);
  }

  expect(drawn(performer).spilled).toBe(before + 1);

  performer.cue('send', narrow);

  expect(drawn(performer).rim).toEqual(dry);
});
